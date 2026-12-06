import type { computeCoverage } from "@carbonos/core/evidence";

type Cov = ReturnType<typeof computeCoverage>;

// Segments: accepted, suggested, no evidence, not applicable. Counts are always printed; fill pattern differs, not just colour.
export function CoverageBar({ c }: { c: Cov }) {
  const segs = [
    { key: "accepted", label: "Accepted", n: c.evidenced, cls: "seg-accepted" },
    { key: "suggested", label: "Suggested, awaiting review", n: c.suggestedOnly, cls: "seg-suggested" },
    { key: "missing", label: "No evidence linked", n: c.missing, cls: "seg-missing" },
    { key: "na", label: "Not applicable", n: c.notApplicable, cls: "seg-na" },
  ];
  const total = segs.reduce((s, x) => s + x.n, 0);
  return (
    <div className="coverage">
      <p><strong>{c.label}</strong>{c.percent === null ? "" : ` (${c.percent}%)`}</p>
      <div className="bar" role="img" aria-label={segs.map((s) => `${s.label}: ${s.n}`).join(", ")}>
        {total === 0 ? <span className="seg seg-missing" style={{ flex: 1 }} /> : segs.filter((s) => s.n).map((s) => <span key={s.key} className={`seg ${s.cls}`} style={{ flex: s.n }} title={`${s.label}: ${s.n}`} />)}
      </div>
      <ul className="legend">{segs.map((s) => <li key={s.key}><span className={`swatch ${s.cls}`} aria-hidden="true" />{s.label}: {s.n}</li>)}</ul>
      {c.undecided > 0 && <p className="muted">{c.undecided} requirement(s) have no applicability decision yet.</p>}
    </div>
  );
}
