// One status vocabulary for requirements, links, findings and jobs. Symbol + label, tone is reinforcement.
const STATUS = {
  pending_review: { label: "Pending review", tone: "info", sym: "?", dashed: true },
  accepted: { label: "Accepted", tone: "ok", sym: "✓" },
  rejected: { label: "Rejected", tone: "bad", sym: "✕" },
  unverified: { label: "Quote not found", tone: "warn", sym: "!" },
  queued: { label: "Queued", tone: "neutral", sym: "…" },
  running: { label: "Running", tone: "info", sym: "▶" },
  succeeded: { label: "Succeeded", tone: "ok", sym: "✓" },
  failed: { label: "Failed", tone: "bad", sym: "✕" },
  needs_ocr: { label: "Needs OCR", tone: "warn", sym: "!" },
  archived: { label: "Archived", tone: "neutral", sym: "–" },
} as const;

export type Status = keyof typeof STATUS;

export function StatusChip({ status }: { status: Status }) {
  const s = STATUS[status];
  const dashed = "dashed" in s && s.dashed;
  return (
    <span className={`chip tone-${s.tone}${dashed ? " dashed" : ""}`}>
      <span aria-hidden="true">{s.sym}</span>
      {s.label}
    </span>
  );
}
