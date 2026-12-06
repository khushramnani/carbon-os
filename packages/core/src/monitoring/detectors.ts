import type { Observation } from "./observations.ts";

export type Frequency = "daily" | "monthly" | "quarterly" | "annual";
export type DatasetInfo = { id: string; name: string; frequency: Frequency | null; thresholdMin: number | null; thresholdMax: number | null };
export type StoredObservation = Pick<Observation, "rowNumber" | "period" | "value"> & { id: string };

export type MonitoringDraft = {
  detectorId: string; detectorVersion: "1"; origin: "rule"; severity: "high" | "medium" | "low";
  title: string; explanation: string; dedupeKey: string; requirementIds: string[]; observationIds: string[]; datasetId: string;
};

const list = (xs: (string | number)[], max = 10) => xs.slice(0, max).join(", ") + (xs.length > max ? `, and ${xs.length - max} more` : "");
const draft = (d: DatasetInfo, id: string, severity: MonitoringDraft["severity"], title: string, explanation: string, observationIds: string[], keySuffix = ""): MonitoringDraft =>
  ({ detectorId: id, detectorVersion: "1", origin: "rule", severity, title, explanation, dedupeKey: `${id}:${d.id}${keySuffix}`, requirementIds: [], observationIds, datasetId: d.id });

const key = (iso: string, f: Frequency) =>
  f === "annual" ? iso.slice(0, 4) : f === "monthly" ? iso.slice(0, 7) : f === "quarterly" ? `${iso.slice(0, 4)}-Q${Math.floor((+iso.slice(5, 7) - 1) / 3) + 1}` : iso;

function nextKey(k: string, f: Frequency): string {
  if (f === "annual") return String(+k + 1);
  if (f === "quarterly") { const [y, q] = k.split("-Q").map(Number); return q === 4 ? `${y + 1}-Q1` : `${y}-Q${q + 1}`; }
  const d = new Date(f === "monthly" ? `${k}-01T00:00:00Z` : `${k}T00:00:00Z`);
  if (f === "monthly") d.setUTCMonth(d.getUTCMonth() + 1); else d.setUTCDate(d.getUTCDate() + 1);
  return d.toISOString().slice(0, f === "monthly" ? 7 : 10);
}

// Pure rules over one dataset. Each returns at most one aggregated finding, so a 100k-row file cannot flood the list.
export function detectMonitoring(d: DatasetInfo, obs: StoredObservation[]): MonitoringDraft[] {
  const out: MonitoringDraft[] = [];

  const unreadable = obs.filter((o) => o.value === null || o.period === null);
  if (unreadable.length)
    out.push(draft(d, "missing_values", "medium", `${unreadable.length} row(s) with a missing or unreadable value or period in ${d.name}`,
      `Rows ${list(unreadable.map((o) => o.rowNumber))} have a blank or unreadable value or period.`, unreadable.map((o) => o.id)));

  const byPeriod = new Map<string, StoredObservation[]>();
  for (const o of obs) if (o.period) byPeriod.set(o.period, [...(byPeriod.get(o.period) ?? []), o]);
  const dups = [...byPeriod].filter(([, v]) => v.length > 1);
  if (dups.length)
    out.push(draft(d, "duplicate_periods", "medium", `${dups.length} period(s) appear more than once in ${d.name}`,
      `Periods ${list(dups.map(([p]) => p))} each have more than one row (rows ${list(dups.flatMap(([, v]) => v.map((o) => o.rowNumber)))}).`, dups.flatMap(([, v]) => v.map((o) => o.id))));

  if (d.frequency && byPeriod.size > 1) {
    const f = d.frequency;
    const have = new Set([...byPeriod.keys()].map((p) => key(p, f)));
    const sorted = [...have].sort();
    const missing: string[] = [];
    // ponytail: capped walk; a daily series spanning decades stops early. Raise the cap if that is a real case.
    for (let k = sorted[0], n = 0; k < sorted[sorted.length - 1] && n < 100_000; k = nextKey(k, f), n++) if (!have.has(k)) missing.push(k);
    if (missing.length)
      out.push(draft(d, "missing_periods", "medium", `${missing.length} expected ${f} period(s) have no row in ${d.name}`,
        `No rows found for ${list(missing)}, between ${sorted[0]} and ${sorted[sorted.length - 1]}.`, []));
  }

  if (d.thresholdMin !== null || d.thresholdMax !== null) {
    const bad = obs.filter((o) => o.value !== null && ((d.thresholdMax !== null && o.value > d.thresholdMax) || (d.thresholdMin !== null && o.value < d.thresholdMin)));
    if (bad.length)
      out.push(draft(d, "threshold_breach", "high", `${bad.length} value(s) outside the configured limits in ${d.name}`,
        `Rows ${list(bad.map((o) => o.rowNumber))} fall outside the configured range (min ${d.thresholdMin ?? "none"}, max ${d.thresholdMax ?? "none"}).`,
        bad.map((o) => o.id), `:${d.thresholdMin}:${d.thresholdMax}`));
  }
  return out;
}
