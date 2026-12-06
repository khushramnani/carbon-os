export type DetectorRow = {
  requirementId: string; code: string | null; title: string; obligation: "mandatory" | "conditional" | "optional";
  applicability: "applicable" | "not_applicable" | null; accepted: number; suggested: number;
};

export const MISSING_EVIDENCE = { id: "missing_evidence", version: "1" } as const;
const SEVERITY = { mandatory: "high", conditional: "medium", optional: "low" } as const;

// Pure rule. Flags applicable requirements with no accepted evidence. Wording is hedged on purpose:
// it reports what is linked, never that anything is compliant or valid.
export function missingEvidence(projectId: string, rows: DetectorRow[]) {
  return rows.filter((r) => r.applicability === "applicable" && r.accepted === 0).map((r) => ({
    detectorId: MISSING_EVIDENCE.id,
    detectorVersion: MISSING_EVIDENCE.version,
    origin: "rule" as const,
    severity: SEVERITY[r.obligation],
    title: `No accepted evidence for ${r.code ?? r.title}`,
    explanation: r.suggested > 0
      ? `${r.suggested} suggested passage(s) await review. No evidence is accepted for this ${r.obligation} requirement yet.`
      : `No evidence is linked to this ${r.obligation} requirement.`,
    dedupeKey: `${MISSING_EVIDENCE.id}:${projectId}:${r.requirementId}`,
    requirementIds: [r.requirementId],
  }));
}
