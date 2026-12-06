import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import type { StructuredExtractor } from "@carbonos/platform/ai";
import { buildSeries, dateMismatches, detectMonitoring, extractDateFacts, layout, MappingError, parseCsv, parsePeriod, parseValue, toObservations } from "./index.ts";

const banned = readFileSync("../../docs/banned-words.txt", "utf8").split(/\s+/).filter(Boolean);

test("csv: quotes, escaped quotes, embedded newlines, CRLF, BOM, blank lines", () => {
  const rows = parseCsv('\uFEFFperiod,value,note\r\n2025-01,1.5,"a, b"\r\n\r\n2025-02,2,"say ""hi""\nthere"\n');
  assert.deepEqual(rows, [["period", "value", "note"], ["2025-01", "1.5", "a, b"], ["2025-02", "2", 'say "hi"\nthere']]);
  assert.throws(() => parseCsv('a,b\n"open'), /quoted/);
  assert.deepEqual(parseCsv("a,b"), [["a", "b"]]);
});

test("periods and values: only unambiguous formats are read", () => {
  assert.deepEqual([parsePeriod("2025-03-15"), parsePeriod("2025-03"), parsePeriod("03/04/2025"), parsePeriod("2025-02-30"), parsePeriod("")], ["2025-03-15", "2025-03-01", null, null, null]);
  assert.deepEqual([parseValue("12.5"), parseValue(" -3 "), parseValue("1e3"), parseValue("n/a"), parseValue(""), parseValue("1,234")], [12.5, -3, 1000, null, null, null]);
});

test("mapping: row numbers are 1-based data rows, bad column names are rejected with the available headers", () => {
  const { observations } = toObservations(parseCsv("date,ch4\n2025-01,5\n2025-02,x"), { period: "date", value: "ch4" });
  assert.deepEqual(observations.map((o) => [o.rowNumber, o.period, o.value]), [[1, "2025-01-01", 5], [2, "2025-02-01", null]]);
  assert.throws(() => toObservations(parseCsv("a,b\n1,2"), { period: "a", value: "nope" }), (e: Error) => e instanceof MappingError && /Available: a, b/.test(e.message));
  assert.throws(() => toObservations(parseCsv("a,a\n1,2"), { period: "a", value: "a" }), MappingError);
});

const ds = { id: "d1", name: "Methane", frequency: "monthly" as const, thresholdMin: null, thresholdMax: 10 };
const ob = (n: number, period: string | null, value: number | null) => ({ id: `o${n}`, rowNumber: n, period, value });

test("detectors: missing values, duplicates, missing periods, threshold; each cites its rows", () => {
  const obs = [ob(1, "2025-01-01", 5), ob(2, "2025-02-01", 20), ob(3, "2025-02-01", 6), ob(4, "2025-05-01", null), ob(5, null, 3)];
  const out = Object.fromEntries(detectMonitoring(ds, obs).map((d) => [d.detectorId, d]));
  assert.deepEqual(out.missing_values.observationIds, ["o4", "o5"]);
  assert.deepEqual(out.duplicate_periods.observationIds, ["o2", "o3"]);
  assert.match(out.missing_periods.explanation, /2025-03, 2025-04/);
  assert.deepEqual([out.threshold_breach.observationIds, out.threshold_breach.severity], [["o2"], "high"]);
  assert.equal(out.threshold_breach.dedupeKey, "threshold_breach:d1:null:10");
  for (const d of Object.values(out)) { assert.equal(d.datasetId, "d1"); for (const w of banned) assert.doesNotMatch(`${d.title} ${d.explanation}`.toLowerCase(), new RegExp(`\\b${w}\\b`)); }
});

test("detectors: clean data and unset options produce nothing", () => {
  const clean = [ob(1, "2025-01-01", 1), ob(2, "2025-02-01", 2), ob(3, "2025-03-01", 3)];
  assert.deepEqual(detectMonitoring(ds, clean), []);
  assert.deepEqual(detectMonitoring({ ...ds, frequency: null, thresholdMax: null }, [ob(1, "2025-01-01", 1), ob(2, "2025-09-01", 99)]), []);
});

test("missing periods: quarterly, annual and daily steps", () => {
  const f = (frequency: any, periods: string[]) => detectMonitoring({ ...ds, frequency, thresholdMax: null }, periods.map((p, i) => ob(i + 1, p, 1))).map((d) => d.explanation);
  assert.match(f("quarterly", ["2024-01-15", "2025-01-15"])[0], /2024-Q2, 2024-Q3, 2024-Q4/);
  assert.match(f("annual", ["2021-06-01", "2024-06-01"])[0], /2022, 2023/);
  assert.match(f("daily", ["2025-02-27", "2025-03-02"])[0], /2025-02-28, 2025-03-01/);
  assert.deepEqual(f("monthly", ["2025-01-31", "2025-02-01"]), []); // same-month rows are distinct months, no gap
});

const fake = (facts: any[]): StructuredExtractor => ({ extract: async ({ schema }: any) => schema.parse({ facts }) });
const page = { page: 2, text: "Plugging of the well was completed on 12 March 2025 by the operator." };

test("date facts: invented quotes and wrong pages are dropped; mismatch needs two files and two dates", async () => {
  const q = "Plugging of the well was completed on 12 March 2025";
  const kept = await extractDateFacts({ evidenceFileId: "e1", pages: [page], extractor: fake([
    { field: "well_plugging_date", date: "2025-03-12", sourcePage: 2, quote: q },
    { field: "well_plugging_date", date: "2025-03-12", sourcePage: 2, quote: "a sentence nobody wrote anywhere" },
    { field: "well_plugging_date", date: "2025-03-12", sourcePage: 7, quote: q },
  ]) });
  assert.equal(kept.length, 1);
  const other = { ...kept[0], evidenceFileId: "e2", date: "2025-03-21", quote: "Plugged 21 March 2025" };
  assert.equal(dateMismatches("p1", [kept[0], other]).length, 1);
  assert.equal(dateMismatches("p1", [kept[0], { ...other, date: kept[0].date }]).length, 0); // agree
  assert.equal(dateMismatches("p1", [kept[0], { ...other, evidenceFileId: "e1" }]).length, 0); // same file
  const m = dateMismatches("p1", [kept[0], other])[0];
  assert.deepEqual([m.origin, m.evidenceFileIds], ["ai", ["e1", "e2"]]);
  assert.match(m.explanation, /2025-03-12.*2025-03-21/);
  await assert.rejects(extractDateFacts({ evidenceFileId: "e", pages: [page], extractor: fake([{ field: "x", date: "2025-02-31", sourcePage: 2, quote: q }]) })); // impossible date
});

test("chart: unplottable rows skipped, order by period, flags kept, layout inside the frame", () => {
  const s = buildSeries([ob(3, "2025-03-01", 9), ob(1, "2025-01-01", 1), ob(2, null, 5), ob(4, "2025-02-01", null)], new Set(["o3"]));
  assert.deepEqual(s.map((p) => [p.rowNumber, p.flagged]), [[1, false], [3, true]]);
  const l = layout(s, 400, 200);
  assert.ok(l[0].x < l[1].x && l[0].y > l[1].y);
  assert.ok(l.every((p) => p.x >= 0 && p.x <= 400 && p.y >= 0 && p.y <= 200));
  assert.deepEqual(layout([], 10, 10), []);
  assert.equal(layout([s[0]], 400, 200)[0].x, 200);
});
