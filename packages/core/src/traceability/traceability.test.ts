import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { buildSummary, collapseRequirements, csvCell, filterCategory, graphToList, layoutColumns, renderReportHtml, requirementsCsv, type Graph, type ReportData } from "./index.ts";

const banned = readFileSync("../../docs/banned-words.txt", "utf8").split(/\s+/).filter(Boolean);

const summary = buildSummary({
  coverageRows: [{ applicability: "applicable", accepted: 1, suggested: 0 }, { applicability: "applicable", accepted: 0, suggested: 1 }, { applicability: "not_applicable", accepted: 0, suggested: 0 }, { applicability: null, accepted: 0, suggested: 0 }],
  openFindings: [{ severity: "high", origin: "rule" }, { severity: "low", origin: "ai" }, { severity: "low", origin: "person" }],
  pendingLinks: 2, pendingRequirements: 3, recent: [],
});

test("summary: counts first, open findings by severity, unreviewed AI is never hidden", () => {
  assert.equal(summary.coverage.label, "1 of 2 applicable requirements have accepted evidence");
  assert.deepEqual(summary.openBySeverity, { high: 1, medium: 0, low: 2 });
  assert.deepEqual(summary.unreviewedAi, { requirements: 3, links: 2, findings: 1, total: 6 });
});

const n = (id: string, type: any, label: string, meta: any = {}) => ({ id, type, label, meta });
const g: Graph = {
  nodes: [
    n("project:p", "project", "P"), n("version:v", "version", "M 1.0"),
    n("req:a1", "requirement", "A1", { category: "monitoring" }), n("req:a2", "requirement", "A2", { category: "monitoring" }), n("req:b1", "requirement", "B1", { category: "permits" }),
    n("decision:app:a1", "decision", "Applicable, by Sam"),
    n("ev:e1", "evidence", "Cert v1", { category: "permits" }), n("ev:e2", "evidence", "Log v1"),
    n("finding:f1", "finding", "Gap", { severity: "high", status: "open" }), n("finding:f2", "finding", "Manual note", { severity: "low", status: "open" }),
    n("decision:r1", "decision", "dismissed, by Sam"),
  ],
  edges: [
    { from: "project:p", to: "version:v", kind: "uses" }, { from: "version:v", to: "req:a1", kind: "contains" }, { from: "version:v", to: "req:a2", kind: "contains" }, { from: "version:v", to: "req:b1", kind: "contains" },
    { from: "req:a1", to: "decision:app:a1", kind: "decided" },
    { from: "req:a1", to: "ev:e1", kind: "link:accepted:ai:Sam" }, { from: "req:b1", to: "ev:e2", kind: "link:pending_review:ai" },
    { from: "req:a2", to: "finding:f1", kind: "raised" }, { from: "ev:e1", to: "finding:f1", kind: "cited" }, { from: "finding:f1", to: "decision:r1", kind: "decided" },
  ],
};

test("graph: categories collapse into group nodes with merged edges; expanding restores them", () => {
  const c = collapseRequirements(g, new Set());
  assert.deepEqual(c.nodes.filter((x) => x.type === "requirement").map((x) => x.label).sort(), ["monitoring (2)", "permits (1)"]);
  assert.ok(!c.nodes.some((x) => x.id === "decision:app:a1"));
  assert.ok(c.edges.every((e) => c.nodes.some((x) => x.id === e.from) && c.nodes.some((x) => x.id === e.to)));
  assert.equal(c.edges.filter((e) => e.from === "version:v").length, 2);
  const e = collapseRequirements(g, new Set(["monitoring"]));
  assert.deepEqual(e.nodes.filter((x) => x.type === "requirement").map((x) => x.id).sort(), ["group:permits", "req:a1", "req:a2"]);
});

test("graph: category filter keeps its neighbours and never pulls in other categories", () => {
  const f = filterCategory(g, "monitoring");
  assert.deepEqual(f.nodes.map((x) => x.id).sort(), ["decision:app:a1", "decision:r1", "ev:e1", "finding:f1", "project:p", "req:a1", "req:a2", "version:v"]);
  assert.ok(!f.nodes.some((x) => x.id === "req:b1" || x.id === "ev:e2"));
});

test("graph layout: left-to-right columns, every edge has both ends placed", () => {
  const l = layoutColumns(g);
  const x = (id: string) => l.nodes.find((q) => q.id === id)!.x;
  assert.ok(x("project:p") < x("version:v") && x("version:v") < x("req:a1") && x("req:a1") < x("ev:e1") && x("ev:e1") < x("finding:f1") && x("finding:f1") < x("decision:r1"));
  assert.equal(l.edges.length, g.edges.length);
  assert.ok(l.width > 0 && l.height > 0);
});

test("list alternative: same relationships as text, plus findings with no requirement", () => {
  const list = graphToList(g);
  assert.deepEqual(list.find((s) => s.heading === "A1")!.items, ["Decision: Applicable, by Sam", "Evidence: Cert v1, accepted, suggested by AI, decided by Sam"]);
  assert.deepEqual(list.find((s) => s.heading === "A2")!.items, ["Finding: Gap (high, open)"]);
  assert.deepEqual(list.find((s) => s.heading === "B1")!.items, ["Evidence: Log v1, pending review, suggested by AI"]);
  assert.deepEqual(list.at(-1), { heading: "Findings not tied to a requirement", items: ["Finding: Manual note (low, open)"] });
});

const data = (over: Partial<ReportData> = {}): ReportData => ({
  project: { name: "Project One", developerOrganization: "Acme", startDate: null, creditingPeriodStart: null, creditingPeriodEnd: null },
  methodology: { name: "Method", versionLabel: "1.0" }, generatedAt: "2026-12-06", summary,
  requirements: [{ code: "4.2", title: "Monitor wells", category: "monitoring", obligation: "mandatory", sourcePage: 3, sourceText: "The proponent shall monitor each well.", applicability: "applicable",
    links: [{ evidenceTitle: "Cert", versionNo: 2, current: true, sourcePage: 1, quote: "Issued on 3 May.", quoteVerified: true, origin: "ai", status: "accepted", reviewer: "Sam" },
            { evidenceTitle: "Old", versionNo: 1, current: false, sourcePage: null, quote: "Old text.", quoteVerified: false, origin: "person", status: "accepted", reviewer: null }] }],
  findings: [{ title: "Gap", severity: "high", origin: "rule", status: "open", explanation: "No evidence is linked." }], ...over,
});

test("report: shows counts, formula, unreviewed AI notice, reviewer names and quote status; static wording avoids banned words", () => {
  const html = renderReportHtml(data());
  for (const s of ["1 of 2 applicable requirements have accepted evidence", "6 AI suggestion(s) have not been decided", "decided by Sam", "Quote found on page", "Quote not found on page", "(replaced version)", "does not state that any requirement is met", "Coverage = applicable requirements"])
    assert.ok(html.includes(s), s);
  const text = html.replace(/<style>[\s\S]*<\/style>/, "").replace(/<[^>]+>/g, " ").toLowerCase();
  for (const w of banned) assert.doesNotMatch(text, new RegExp(`\\b${w}\\b`), w);
});

test("report: every dynamic value is escaped", () => {
  const evil = '<img src=x onerror=alert(1)>"&';
  const html = renderReportHtml(data({
    project: { name: evil, developerOrganization: evil, startDate: null, creditingPeriodStart: null, creditingPeriodEnd: null },
    requirements: [{ ...data().requirements[0], title: evil, sourceText: evil, links: [{ ...data().requirements[0].links[0], evidenceTitle: evil, quote: evil, reviewer: evil }] }],
    findings: [{ title: evil, severity: "high", origin: "rule", status: "open", explanation: evil }],
  }));
  assert.ok(!html.includes("<img"));
  assert.ok(html.includes("&lt;img src=x onerror=alert(1)&gt;&quot;&amp;"));
});

test("csv: formula injection guarded, quoting correct, counts only current evidence", () => {
  assert.deepEqual(["=1+1", "+x", "-x", "@x", "\tx", "plain", 5, null].map((v) => csvCell(v as any)), ["'=1+1", "'+x", "'-x", "'@x", "'\tx", "plain", "5", ""]);
  assert.equal(csvCell('a,"b"'), '"a,""b"""');
  assert.equal(csvCell(-3), "-3"); // numbers are not text, no prefix
  const csv = requirementsCsv(data({ requirements: [{ ...data().requirements[0], title: "=HYPERLINK(\"x\")" }] }));
  const [head, row] = csv.trim().split("\r\n");
  assert.equal(head, "Code,Requirement,Category,Obligation,Applicability,Accepted evidence,Suggested evidence,Evidence");
  assert.match(row, /^4\.2,"'=HYPERLINK\(""x""\)",monitoring,mandatory,applicable,1,0,Cert v2 p1 \(accepted\); Old v1 \(accepted\)$/);
});
