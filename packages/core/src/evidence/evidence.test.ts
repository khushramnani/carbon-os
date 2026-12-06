import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import type { StructuredExtractor } from "@carbonos/platform/ai";
import { computeCoverage } from "./coverage.ts";
import { missingEvidence } from "./detectors.ts";
import { matchEvidence } from "./match.ts";

const banned = readFileSync("../../docs/banned-words.txt", "utf8").split(/\s+/).filter(Boolean);

test("coverage follows the plan's formula and shows counts", () => {
  const c = computeCoverage([
    { applicability: "applicable", accepted: 2, suggested: 0 },
    { applicability: "applicable", accepted: 0, suggested: 1 },
    { applicability: "applicable", accepted: 0, suggested: 0 },
    { applicability: "not_applicable", accepted: 5, suggested: 0 },
    { applicability: null, accepted: 1, suggested: 0 },
  ]);
  assert.deepEqual([c.applicable, c.evidenced, c.suggestedOnly, c.missing, c.notApplicable, c.undecided, c.percent], [3, 1, 1, 1, 1, 1, 33]);
  assert.equal(c.label, "1 of 3 applicable requirements have accepted evidence");
  assert.equal(computeCoverage([]).percent, null); // no applicable requirements: no percentage
});

test("missing-evidence detector: applicable + no accepted only, severity by obligation, stable dedupe key, no banned words", () => {
  const row = (id: string, o: any, accepted: number, applicability: any = "applicable", suggested = 0) =>
    ({ requirementId: id, code: id === "r1" ? "4.2" : null, title: `Title ${id}`, obligation: o, applicability, accepted, suggested });
  const out = missingEvidence("p1", [row("r1", "mandatory", 0), row("r2", "optional", 0, "applicable", 2), row("r3", "mandatory", 1), row("r4", "mandatory", 0, "not_applicable"), row("r5", "mandatory", 0, null)]);
  assert.deepEqual(out.map((f) => [f.dedupeKey, f.severity]), [["missing_evidence:p1:r1", "high"], ["missing_evidence:p1:r2", "low"]]);
  assert.equal(out[0].title, "No accepted evidence for 4.2");
  assert.match(out[1].explanation, /2 suggested passage\(s\) await review/);
  for (const f of out) for (const w of banned) assert.doesNotMatch(`${f.title} ${f.explanation}`.toLowerCase(), new RegExp(`\\b${w}\\b`));
});

const req = { id: "r1", title: "Plugging certificate", category: "permits", expectedEvidence: null, sourceText: "src" };
const text = "The well plugging certificate was issued by the regulator on 3 May 2025.";
const cand = { chunkId: "c1", evidenceFileId: "e1", text: `[[page 4]]\n${text}`, pages: [{ page: 4, text }] };
const fake = (matches: any[]): StructuredExtractor => ({ extract: async ({ schema }: any) => schema.parse({ matches }) });

test("matcher verifies quotes, drops invented chunk ids, never calls the model without candidates", async () => {
  const out = await matchEvidence({
    requirement: req, candidates: [cand],
    extractor: fake([
      { chunkId: "c1", sourcePage: 4, quote: "plugging certificate was issued by the regulator", rationale: "appears to support" },
      { chunkId: "c1", sourcePage: 4, quote: "a passage the model made up entirely", rationale: "x" },
      { chunkId: "c1", sourcePage: 9, quote: "plugging certificate was issued by the regulator", rationale: "wrong page" },
      { chunkId: "nope", sourcePage: 4, quote: "plugging certificate was issued by the regulator", rationale: "bad id" },
    ]),
  });
  assert.deepEqual(out.map((s) => s.quoteVerified), [true, false, false]);
  assert.equal(out[0].evidenceFileId, "e1");
  const never = { extract: async () => { throw new Error("must not be called"); } } as unknown as StructuredExtractor;
  assert.deepEqual(await matchEvidence({ requirement: req, candidates: [], extractor: never }), []);
});

test("matcher sends requirement and evidence as delimited data", async () => {
  let doc = "";
  await matchEvidence({ requirement: req, candidates: [cand], extractor: { extract: async ({ document, schema }: any) => { doc = document; return schema.parse({ matches: [] }); } } });
  assert.match(doc, /^<requirement>/);
  assert.match(doc, /<chunk id="c1">/);
});
