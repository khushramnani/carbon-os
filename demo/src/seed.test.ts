import test from "node:test";
import assert from "node:assert/strict";
import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import { buildSummary } from "@carbonos/core/traceability";
import {
  applicabilityRepo, type Db, demoContext, evidenceRepo, findingsRepo, ForbiddenError, linksRepo, monitoringRepo, projectsRepo, provenanceGraph, reportInputs, summaryInputs,
} from "@carbonos/db";
import { DEMO_OWNER, seedDemo } from "./seed.ts";

// Cast: pnpm installs separate drizzle-orm variants per peer set, whose classes are not type-compatible.
const raw = drizzle(new PGlite());
await migrate(raw, { migrationsFolder: "../packages/db/migrations" });
const db = raw as unknown as Db;
const seeded = await seedDemo(db);
const ctx = (await demoContext(db))!;
const project = (await projectsRepo(db, ctx).list())[0];

test("seed creates the demo org once and is idempotent", async () => {
  assert.equal(seeded.created, true);
  assert.deepEqual([ctx.orgId, ctx.readOnly, ctx.role], [seeded.orgId, true, "reviewer"]);
  assert.equal((await seedDemo(db)).created, false);
  assert.equal((await projectsRepo(db, ctx).list()).length, 1);
});

test("demo shows the story: coverage counts, planted findings, unreviewed AI, a decision on record", async () => {
  const s = buildSummary(await summaryInputs(db, ctx, project.id));
  assert.equal(s.coverage.label, "3 of 8 applicable requirements have accepted evidence");
  assert.deepEqual([s.coverage.suggestedOnly, s.coverage.notApplicable, s.coverage.undecided], [2, 1, 1]);
  const all = await findingsRepo(db, ctx).list(project.id);
  assert.deepEqual([...new Set(all.map((x) => x.detectorId))].sort(), ["date_mismatch", "duplicate_periods", "missing_evidence", "missing_periods", "missing_values", "threshold_breach"]);
  assert.equal(all.filter((x) => x.detectorId === "missing_evidence").length, 5);
  assert.equal(all.length, 10);
  assert.equal(all.find((x) => x.detectorId === "missing_values")!.status, "dismissed");
  assert.equal(s.unreviewedAi.links, 2);
  const mismatch = (await findingsRepo(db, ctx).get(all.find((x) => x.detectorId === "date_mismatch")!.id))!;
  assert.equal(mismatch.evidenceFileIds.length, 2);
  assert.match(mismatch.explanation, /2025-03-12.*2025-03-21/);
  const breach = (await findingsRepo(db, ctx).get(all.find((x) => x.detectorId === "threshold_breach")!.id))!;
  assert.deepEqual(breach.observations.map((o) => [o.rowNumber, o.value]), [[10, 14.8]]);
});

test("replaced certificate keeps history; the graph and report build from the seed", async () => {
  const items = await evidenceRepo(db, ctx).listItems(project.id);
  const cert = items.find((i) => i.item.title === "Well plugging certificate")!;
  assert.equal(cert.current.versionNo, 2);
  assert.equal((await evidenceRepo(db, ctx).history(cert.item.id)).length, 2);
  const g = await provenanceGraph(db, ctx, project.id);
  assert.ok(g.nodes.some((n) => n.type === "decision") && g.nodes.some((n) => n.type === "finding"));
  const r = await reportInputs(db, ctx, project.id);
  assert.equal(r.requirements.length, 10);
  assert.ok(r.requirements.flatMap((q) => q.links).every((l) => l.quoteVerified));
});

test("the demo organization is read-only for every write path", async () => {
  const link = (await linksRepo(db, ctx).list(project.id)).find((l) => l.status === "pending_review")!;
  const finding = (await findingsRepo(db, ctx).list(project.id, { status: "open" }))[0];
  const d = (await monitoringRepo(db, ctx).list(project.id))[0];
  const writes: [string, () => Promise<unknown>][] = [
    ["create project", () => projectsRepo(db, ctx).create({ name: "x" })],
    ["update project", () => projectsRepo(db, ctx).update(project.id, { name: "x" })],
    ["archive project", () => projectsRepo(db, ctx).archive(project.id)],
    ["create evidence", () => evidenceRepo(db, ctx).createItem(project.id, { category: "c", title: "t" })],
    ["decide applicability", () => applicabilityRepo(db, ctx).decide(project.id, "00000000-0000-4000-8000-000000000002", "applicable")],
    ["review link", () => linksRepo(db, ctx).review(link.id, "accepted")],
    ["add manual link", () => linksRepo(db, ctx).addManual(project.id, { requirementId: link.requirementId, evidenceFileId: link.evidenceFileId, quote: "q" })],
    ["review finding", () => findingsRepo(db, ctx).review(finding.id, "resolved")],
    ["manual finding", () => findingsRepo(db, ctx).addManual(project.id, { title: "t", explanation: "e", severity: "low" })],
    ["create findings", () => findingsRepo(db, ctx).createMany(project.id, [])],
    ["import dataset", () => monitoringRepo(db, ctx).importDataset(project.id, { fileId: d.fileId, name: "n", columnMapping: { period: "a", value: "b" }, observations: [] })],
  ];
  for (const [name, fn] of writes) await assert.rejects(fn(), ForbiddenError, name);
  assert.equal((await linksRepo(db, ctx).list(project.id)).find((l) => l.id === link.id)!.status, "pending_review");
});

test("owner id is a fixed constant so reseeding never creates a second owner", () => assert.match(DEMO_OWNER, /^00000000-/));
