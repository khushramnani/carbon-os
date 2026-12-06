import { computeCoverage, type CoverageRow } from "../evidence/coverage.ts";

export type Severity = "high" | "medium" | "low";

export function buildSummary(i: {
  coverageRows: CoverageRow[]; openFindings: { severity: Severity; origin: string }[];
  pendingLinks: number; pendingRequirements: number; recent: { action: string; entityType: string; at: string; actor: string }[];
}) {
  const aiFindings = i.openFindings.filter((f) => f.origin === "ai").length;
  return {
    coverage: computeCoverage(i.coverageRows),
    openBySeverity: { high: i.openFindings.filter((f) => f.severity === "high").length, medium: i.openFindings.filter((f) => f.severity === "medium").length, low: i.openFindings.filter((f) => f.severity === "low").length },
    openTotal: i.openFindings.length,
    // AI output a person has not decided on yet. Shown on the summary so unreviewed work is never hidden.
    unreviewedAi: { requirements: i.pendingRequirements, links: i.pendingLinks, findings: aiFindings, total: i.pendingRequirements + i.pendingLinks + aiFindings },
    recent: i.recent,
  };
}
export type Summary = ReturnType<typeof buildSummary>;
