import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { buildSummary, graphToList, renderReportHtml, requirementsCsv } from "@carbonos/core/traceability";
import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import {
  applicabilityRepo, dashboardRows, evidenceRepo, findingsRepo, linksRepo, NotFoundError, projectsRepo, provenanceGraph, reportInputs,
  resolveContext, signUp, summaryInputs,
} from "./index.ts";
import { files, methodologies, methodologyRequirements, methodologyVersions } from "./schema.ts";

const db = drizzle(new PGlite());
await migrate(db, { migrationsFolder: "./migrations" });
const mkOrg = async (name: string) => {
  const userId = randomUUID();
  const org = await signUp(db, { userId, displayName: name, orgName: name });
  return { org, ctx: (await resolveContext(db, userId, org.id))! };
};
const A = await mkOrg("Sam");
const B = await mkOrg("Other");
const mkFile = async () => (await db.insert(files).values({ orgId: A.org.id, storageKey: randomUUID(), sha256: "x", mimeType: "application/pdf", sizeBytes: 1, uploaderId: A.ctx.userId }).returning())[0];

// Scenario: 3 requirements (2 monitoring, 1 permits), one rejected; evidence replaced once; one accepted link, one pending link; one finding.
const [m] = await db.insert(methodologies).values({ name: "Method", visibility: "public" }).returning();
const [v] = await db.insert(methodologyVersions).values({ methodologyId: m.id, versionLabel: "1.0", createdBy: A.ctx.userId }).returning();
const mk = async (title: string, category: string, extra: object = {}) => (await db.insert(methodologyRequirements).values({
  versionId: v.id, code: title.slice(0, 2), title, category, obligation: "mandatory", sourcePage: 1, sourceText: `${title} text`, quoteVerified: true, dedupeKey: randomUUID(), ...extra }).returning())[0];
const r1 = await mk("A1 Monitor wells", "monitoring");
const r2 = await mk("A2 Report leaks", "monitoring", { reviewStatus: "pending_review" });
const r3 = await mk("B1 Permit", "permits");
await mk("Rejected", "permits", { reviewStatus: "rejected" });

const project = await projectsRepo(db, A.ctx).create({ name: "Proj <1>", methodologyVersionId: v.id });
const ev = evidenceRepo(db, A.ctx);
const item = await ev.createItem(project.id, { category: "permits", title: "Plug cert" });
const v1 = await ev.addVersion(item.id, { fileId: (await mkFile()).id });
const v2 = await ev.addVersion(item.id, { fileId: (await mkFile()).id });
await applicabilityRepo(db, A.ctx).decide(project.id, r1.id, "applicable");
await applicabilityRepo(db, A.ctx).decide(project.id, r3.id, "not_applicable", "no permit needed");
const links = linksRepo(db, A.ctx);
await links.suggest(project.id, [
  { requirementId: r1.id, evidenceFileId: v2.id, quote: "Plugged on 3 May 2025.", quoteVerified: true, sourcePage: 2, rationale: "appears to support" },
  { requirementId: r2.id, evidenceFileId: v2.id, quote: "Leak log attached.", quoteVerified: false },
]);
const [l1] = await links.list(project.id);
await links.review(l1.id, "accepted");
await findingsRepo(db, A.ctx).createMany(project.id, [{ detectorId: "missing_evidence", detectorVersion: "1", origin: "rule", severity: "high", title: "No accepted evidence for A2", explanation: "No evidence is linked.", dedupeKey: "k1", requirementIds: [r2.id], evidenceFileIds: [v1.id] }]);
const fid = (await findingsRepo(db, A.ctx).list(project.id))[0].id;
await findingsRepo(db, A.ctx).review(fid, "dismissed", "known gap");

test("graph holds exactly the real relationships, nothing else", async () => {
  const g = await provenanceGraph(db, A.ctx, project.id);
  const ids = g.nodes.map((n) => n.id).sort();
  assert.deepEqual(ids, [`decision:app:${r1.id}`, `decision:app:${r3.id}`, `ev:${v1.id}`, `ev:${v2.id}`, `finding:${fid}`, `project:${project.id}`, `req:${r1.id}`, `req:${r2.id}`, `req:${r3.id}`, `version:${v.id}`].concat(g.nodes.filter((n) => n.id.startsWith("decision:") && !n.id.startsWith("decision:app:")).map((n) => n.id)).sort());
  assert.ok(!g.nodes.some((n) => n.label === "Rejected"));
  const kinds = g.edges.map((e) => `${e.from.split(":")[0]}>${e.to.split(":")[0]}:${e.kind}`).sort();
  assert.deepEqual(kinds, [
    "ev>finding:cited", "finding>decision:decided", "project>version:uses", "req>decision:decided", "req>decision:decided",
    "req>ev:link:accepted:ai:Sam", "req>ev:link:pending_review:ai", "req>finding:raised", "version>req:contains", "version>req:contains", "version>req:contains",
  ].sort());
  assert.ok(g.edges.every((e) => ids.includes(e.from) && ids.includes(e.to)));
  assert.equal(g.nodes.find((n) => n.id === `ev:${v1.id}`)!.meta.current, false); // replaced version still shown
  assert.equal(g.nodes.find((n) => n.id === `finding:${fid}`)!.meta.status, "dismissed");
  assert.ok(graphToList(g).some((s) => s.heading.startsWith("A1") && s.items.some((i) => i.includes("decided by Sam"))));
});

test("summary inputs: coverage counts, open findings, unreviewed AI, recent activity about this project", async () => {
  const s = buildSummary(await summaryInputs(db, A.ctx, project.id));
  assert.equal(s.coverage.label, "1 of 1 applicable requirements have accepted evidence");
  assert.deepEqual([s.coverage.notApplicable, s.coverage.undecided], [1, 1]);
  assert.equal(s.openTotal, 0); // the only finding was dismissed
  assert.deepEqual(s.unreviewedAi, { requirements: 3, links: 1, findings: 0, total: 4 }); // all three non-rejected requirements default to pending review, plus one pending link
  assert.ok(s.recent.length > 0 && s.recent.length <= 10);
  assert.ok(s.recent.some((e) => e.action === "finding.dismissed" && e.actor === "Sam"));
  assert.ok(s.recent.some((e) => e.action === "applicability.decided"));
  const other = await projectsRepo(db, A.ctx).create({ name: "Quiet" });
  assert.ok(buildSummary(await summaryInputs(db, A.ctx, other.id)).recent.every((e) => e.entityType === "project"));
});

test("dashboard lists this org's active projects with their numbers only", async () => {
  const rows = await dashboardRows(db, A.ctx);
  assert.ok(rows.some((r) => r.project.id === project.id && r.coverageRows.length === 3));
  assert.deepEqual(await dashboardRows(db, B.ctx), []);
  const archived = await projectsRepo(db, A.ctx).create({ name: "Gone" });
  await projectsRepo(db, A.ctx).archive(archived.id);
  assert.ok(!(await dashboardRows(db, A.ctx)).some((r) => r.project.id === archived.id));
});

test("org B cannot read A's graph, summary or report inputs", async () => {
  for (const f of [provenanceGraph, summaryInputs, reportInputs]) await assert.rejects(f(db, B.ctx, project.id), NotFoundError);
  const bProject = await projectsRepo(db, B.ctx).create({ name: "B", methodologyVersionId: v.id });
  const g = await provenanceGraph(db, B.ctx, bProject.id);
  assert.ok(!g.nodes.some((n) => n.type === "evidence" || n.type === "finding")); // same public methodology, none of A's links
});

test("database -> summary -> report HTML and CSV, end to end", async () => {
  const input = await reportInputs(db, A.ctx, project.id);
  const summary = buildSummary(await summaryInputs(db, A.ctx, project.id));
  const data = { ...input, generatedAt: "2026-12-06", summary, project: { ...input.project, developerOrganization: null, startDate: null, creditingPeriodStart: null, creditingPeriodEnd: null } };
  const html = renderReportHtml(data as any);
  assert.ok(html.includes("Proj &lt;1&gt;")); // escaped
  assert.ok(html.includes("Plugged on 3 May 2025.") && html.includes("decided by Sam") && html.includes("1 of 1 applicable requirements have accepted evidence"));
  assert.ok(!html.includes("Rejected"));
  const csv = requirementsCsv(data as any).trim().split("\r\n");
  assert.equal(csv.length, 4); // header + 3 non-rejected requirements
  assert.match(csv.find((r) => r.startsWith("A1"))!, /,applicable,1,0,Plug cert v2 p2 \(accepted\)$/);
});
