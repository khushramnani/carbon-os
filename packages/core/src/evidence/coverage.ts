export type CoverageRow = { applicability: "applicable" | "not_applicable" | null; accepted: number; suggested: number };

// Definition from the plan: applicable requirements with at least one human-accepted evidence link,
// over all applicable requirements. Always show the counts beside any percentage.
export function computeCoverage(rows: CoverageRow[]) {
  const applicable = rows.filter((r) => r.applicability === "applicable");
  const evidenced = applicable.filter((r) => r.accepted > 0).length;
  const suggestedOnly = applicable.filter((r) => r.accepted === 0 && r.suggested > 0).length;
  return {
    total: rows.length,
    applicable: applicable.length,
    notApplicable: rows.filter((r) => r.applicability === "not_applicable").length,
    undecided: rows.filter((r) => r.applicability === null).length,
    evidenced,
    suggestedOnly,
    missing: applicable.length - evidenced - suggestedOnly,
    percent: applicable.length ? Math.round((evidenced / applicable.length) * 100) : null,
    label: `${evidenced} of ${applicable.length} applicable requirements have accepted evidence`,
  };
}
