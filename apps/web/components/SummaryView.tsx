import type { Summary } from "@carbonos/core/traceability";
import { CoverageBar } from "./CoverageBar";

const SEV = { high: { label: "High", shape: "▲" }, medium: { label: "Medium", shape: "■" }, low: { label: "Low", shape: "●" } } as const;

export function SeverityMark({ s }: { s: keyof typeof SEV }) {
  return <span className={`sev sev-${s}`}><span aria-hidden="true">{SEV[s].shape}</span> {SEV[s].label}</span>;
}

// Counts before percentages, open findings by severity, and the AI work nobody has decided on yet.
export function SummaryView({ summary }: { summary: Summary }) {
  const u = summary.unreviewedAi;
  return (
    <>
      <CoverageBar c={summary.coverage} />
      <h2>Open findings</h2>
      <p>{(["high", "medium", "low"] as const).map((s) => <span key={s} style={{ marginRight: 16 }}><SeverityMark s={s} />: {summary.openBySeverity[s]}</span>)}</p>
      <h2>AI output awaiting a decision</h2>
      <p>{u.total === 0 ? "None." : `${u.total} item(s): ${u.requirements} requirement(s), ${u.links} evidence link(s), ${u.findings} finding(s).`}</p>
      <h2>Recent activity</h2>
      {summary.recent.length === 0 ? <p className="muted">No activity yet.</p> : (
        <ul>{summary.recent.map((e, i) => <li key={i}>{e.actor}: {e.action.replaceAll(".", " ").replaceAll("_", " ")} <span className="muted">{e.at.slice(0, 16).replace("T", " ")}</span></li>)}</ul>
      )}
    </>
  );
}
