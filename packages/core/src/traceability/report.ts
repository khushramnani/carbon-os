import type { Summary } from "./summary.ts";

export type ReportData = {
  project: { name: string; developerOrganization: string | null; startDate: string | null; creditingPeriodStart: string | null; creditingPeriodEnd: string | null };
  methodology: { name: string; versionLabel: string } | null;
  generatedAt: string;
  summary: Summary;
  requirements: {
    code: string | null; title: string; category: string; obligation: string; sourcePage: number; sourceText: string;
    applicability: "applicable" | "not_applicable" | null;
    links: { evidenceTitle: string; versionNo: number; current: boolean; sourcePage: number | null; quote: string; quoteVerified: boolean; origin: string; status: string; reviewer: string | null }[];
  }[];
  findings: { title: string; severity: string; origin: string; status: string; explanation: string }[];
};

export const esc = (s: unknown) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
const label = (s: string) => esc(s.replaceAll("_", " "));
const originName = (o: string) => (o === "ai" ? "AI" : o === "rule" ? "Rule" : o === "statistic" ? "Statistic" : "Person");

const CSS = `body{font:13px/1.5 system-ui,sans-serif;color:#141A17;max-width:900px;margin:24px auto;padding:0 16px}
h1{font-size:22px}h2{font-size:16px;margin-top:28px;border-bottom:1px solid #E3E5E1}table{border-collapse:collapse;width:100%}
th,td{text-align:left;padding:4px 8px;border-bottom:1px solid #E3E5E1;vertical-align:top}
.source{background:#F3F0E6;font:14px/1.5 Georgia,serif;padding:8px 12px;border:1px solid #E3E5E1;margin:4px 0}
.note{border:1px dashed #141A17;padding:8px 12px}.req{break-inside:avoid;margin:12px 0}
@media print{@page{margin:16mm}body{max-width:none;margin:0}h2{break-after:avoid}}`;

// Static HTML, print-styled. Every dynamic value goes through esc(). Wording says what is linked, never that anything is met.
export function renderReportHtml(d: ReportData): string {
  const c = d.summary.coverage;
  const ai = d.summary.unreviewedAi;
  const reqs = d.requirements.map((r) => `
<section class="req"><h3>${esc(r.code ?? "")} ${esc(r.title)}</h3>
<p>${esc(r.category)} &middot; ${esc(r.obligation)} &middot; ${r.applicability ? label(r.applicability) : "applicability not decided"}</p>
<div class="source">${esc(r.sourceText)} <small>(methodology page ${r.sourcePage})</small></div>
${r.links.length ? r.links.map((l) => `<div><strong>${esc(l.evidenceTitle)} v${l.versionNo}${l.current ? "" : " (replaced version)"}</strong>, ${label(l.status)}, suggested by ${l.origin === "ai" ? "AI" : "a person"}${l.reviewer ? `, decided by ${esc(l.reviewer)}` : ""}
<div class="source">${esc(l.quote)}${l.sourcePage ? ` <small>(page ${l.sourcePage})</small>` : ""} <small>${l.quoteVerified ? "Quote found on page" : "Quote not found on page"}</small></div></div>`).join("") : "<p>No evidence linked.</p>"}
</section>`).join("");
  const fs = d.findings.length ? `<table><thead><tr><th>Finding</th><th>Severity</th><th>Origin</th><th>Status</th></tr></thead><tbody>${d.findings.map((f) =>
    `<tr><td>${esc(f.title)}<br><small>${esc(f.explanation)}</small></td><td>${label(f.severity)}</td><td>${originName(f.origin)}</td><td>${label(f.status)}</td></tr>`).join("")}</tbody></table>` : "<p>No findings recorded.</p>";
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>${esc(d.project.name)} - evidence report</title><style>${CSS}</style></head><body>
<h1>${esc(d.project.name)}: evidence report</h1>
<p>Generated ${esc(d.generatedAt)}${d.methodology ? ` &middot; ${esc(d.methodology.name)} ${esc(d.methodology.versionLabel)}` : ""}${d.project.developerOrganization ? ` &middot; ${esc(d.project.developerOrganization)}` : ""}</p>
<p class="note">This report lists what is linked to each requirement and who decided. It does not state that any requirement is met.${ai.total ? ` ${ai.total} AI suggestion(s) have not been decided by a person.` : ""}</p>
<h2>Summary</h2>
<p><strong>${esc(c.label)}</strong>${c.percent === null ? "" : ` (${c.percent}%)`}</p>
<table><tbody><tr><td>Suggested only, awaiting review</td><td>${c.suggestedOnly}</td></tr><tr><td>No evidence linked</td><td>${c.missing}</td></tr><tr><td>Not applicable</td><td>${c.notApplicable}</td></tr><tr><td>Applicability not decided</td><td>${c.undecided}</td></tr>
<tr><td>Open findings (high / medium / low)</td><td>${d.summary.openBySeverity.high} / ${d.summary.openBySeverity.medium} / ${d.summary.openBySeverity.low}</td></tr></tbody></table>
<p><small>Coverage = applicable requirements with at least one accepted evidence link, divided by all applicable requirements. Only the current version of each evidence item counts.</small></p>
<h2>Requirements</h2>${reqs || "<p>No requirements.</p>"}
<h2>Findings</h2>${fs}
</body></html>`;
}

// Spreadsheets run text that starts with = + - @ as a formula. Prefix such strings so exported data stays data.
export const csvCell = (v: string | number | null): string => {
  if (v === null) return "";
  let s = String(v);
  if (typeof v === "string" && /^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return /[",\r\n]/.test(s) ? `"${s.replaceAll('"', '""')}"` : s;
};

export function requirementsCsv(d: ReportData): string {
  const head = ["Code", "Requirement", "Category", "Obligation", "Applicability", "Accepted evidence", "Suggested evidence", "Evidence"];
  const rows = d.requirements.map((r) => {
    const live = r.links.filter((l) => l.current);
    return [r.code, r.title, r.category, r.obligation, r.applicability ?? "not decided",
      live.filter((l) => l.status === "accepted").length, live.filter((l) => l.status === "pending_review").length,
      r.links.map((l) => `${l.evidenceTitle} v${l.versionNo}${l.sourcePage ? ` p${l.sourcePage}` : ""} (${l.status.replaceAll("_", " ")})`).join("; ")];
  });
  return [head, ...rows].map((r) => r.map((c) => csvCell(c as string | number | null)).join(",")).join("\r\n") + "\r\n";
}
