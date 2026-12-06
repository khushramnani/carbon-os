import { computeCoverage } from "@carbonos/core/evidence";
import { buildSummary, type Graph } from "@carbonos/core/traceability";
import { ProjectsTable } from "../../components/ProjectsTable";
import { ProvenanceGraph } from "../../components/ProvenanceGraph";
import { SummaryView } from "../../components/SummaryView";

// Component gallery with SAMPLE data. Not a real project.
const rows = [
  { applicability: "applicable", accepted: 2, suggested: 0 }, { applicability: "applicable", accepted: 0, suggested: 1 },
  { applicability: "applicable", accepted: 0, suggested: 0 }, { applicability: "not_applicable", accepted: 0, suggested: 0 }, { applicability: null, accepted: 0, suggested: 0 },
] as const;
const summary = buildSummary({
  coverageRows: [...rows], openFindings: [{ severity: "high", origin: "rule" }, { severity: "low", origin: "ai" }],
  pendingLinks: 1, pendingRequirements: 2, recent: [{ action: "link.accepted", entityType: "link", at: "2026-12-06T10:00:00Z", actor: "Sample Reviewer" }],
});
const n = (id: string, type: any, label: string, meta: any = {}) => ({ id, type, label, meta });
const graph: Graph = {
  nodes: [n("project:p", "project", "Sample project"), n("version:v", "version", "Sample methodology 1.0"),
    n("req:1", "requirement", "4.1 Monitor wells", { category: "monitoring" }), n("req:2", "requirement", "4.2 Report leaks", { category: "monitoring" }), n("req:3", "requirement", "5.1 Permits", { category: "permits" }),
    n("ev:1", "evidence", "Plugging certificate v1"), n("finding:1", "finding", "No accepted evidence for 4.2", { severity: "high", status: "open" })],
  edges: [{ from: "project:p", to: "version:v", kind: "uses" }, { from: "version:v", to: "req:1", kind: "contains" }, { from: "version:v", to: "req:2", kind: "contains" }, { from: "version:v", to: "req:3", kind: "contains" },
    { from: "req:1", to: "ev:1", kind: "link:accepted:ai:Sample Reviewer" }, { from: "req:3", to: "ev:1", kind: "link:pending_review:ai" }, { from: "req:2", to: "finding:1", kind: "raised" }],
};

export default function Page() {
  return (
    <>
      <h1>Design gallery (sample data)</h1>
      <h2>Dashboard</h2>
      <ProjectsTable rows={[{ id: "1", name: "Sample project", coverage: computeCoverage([...rows]), open: 2 }]} />
      <h2>Project summary</h2>
      <SummaryView summary={summary} />
      <h2>Provenance graph</h2>
      <ProvenanceGraph graph={graph} />
    </>
  );
}
