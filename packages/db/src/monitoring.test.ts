import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { detectMonitoring, parseCsv, toObservations } from "@carbonos/core/monitoring";
import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import { evidenceRepo, findingsRepo, ForbiddenError, InvalidTransitionError, monitoringRepo, NotFoundError, projectsRepo, resolveContext, signUp } from "./index.ts";
import { files } from "./schema.ts";

const client = new PGlite();
const db = drizzle(client);
await migrate(db, { migrationsFolder: "./migrations" });
const mkOrg = async (name: string) => {
  const userId = randomUUID();
  const org = await signUp(db, { userId, displayName: name, orgName: name });
  return { org, ctx: (await resolveContext(db, userId, org.id))! };
};
const A = await mkOrg("A");
const B = await mkOrg("B");
const mkFile = async (ctx: { orgId: string; userId: string }) =>
  (await db.insert(files).values({ orgId: ctx.orgId, storageKey: randomUUID(), sha256: "x", mimeType: "text/csv", sizeBytes: 1, uploaderId: ctx.userId }).returning())[0];

const CSV = "date,ch4\n2025-01,5\n2025-02,20\n2025-02,6\n2025-05,\n";
const importCsv = async (ctx = A.ctx, projectId?: string, csv = CSV) => {
  const p = projectId ? { id: projectId } : await projectsRepo(db, ctx).create({ name: "P" });
  const mapping = { period: "date", value: "ch4" };
  const d = await monitoringRepo(db, ctx).importDataset(p.id, {
    fileId: (await mkFile(ctx)).id, name: "Methane", unit: "t", frequency: "monthly", thresholdMax: 10,
    columnMapping: mapping, observations: toObservations(parseCsv(csv), mapping).observations,
  });
  return { p, d };
};
const detect = async (ctx: typeof A.ctx, d: any) => {
  const obs = await monitoringRepo(db, ctx).observations(d.id);
  return detectMonitoring({ id: d.id, name: d.name, frequency: d.frequency, thresholdMin: d.thresholdMin, thresholdMax: d.thresholdMax }, obs);
};

test("end to end: CSV -> dataset -> detectors -> findings that cite their source rows; re-run adds nothing", async () => {
  const { p, d } = await importCsv();
  assert.equal(d.rowCount, 4);
  const drafts = await detect(A.ctx, d);
  assert.deepEqual(drafts.map((x) => x.detectorId).sort(), ["duplicate_periods", "missing_periods", "missing_values", "threshold_breach"]);
  const f = findingsRepo(db, A.ctx);
  assert.equal(await f.createMany(p.id, drafts), 4);
  assert.equal(await f.createMany(p.id, await detect(A.ctx, d)), 0);
  const breach = (await f.list(p.id)).find((x) => x.detectorId === "threshold_breach")!;
  const detail = (await f.get(breach.id))!;
  assert.deepEqual(detail.observations.map((o) => [o.rowNumber, o.value]), [[2, 20]]);
  assert.equal(detail.datasetId, d.id);
  assert.equal(detail.origin, "rule");
});

test("a large import is batched and complete", async () => {
  const rows = Array.from({ length: 5000 }, (_, i) => `2025-01-${String((i % 28) + 1).padStart(2, "0")},${i}`);
  const { d } = await importCsv(A.ctx, undefined, `date,ch4\n${rows.join("\n")}\n`);
  assert.equal((await monitoringRepo(db, A.ctx).observations(d.id)).length, 5000);
  assert.equal((await monitoringRepo(db, A.ctx).observations(d.id, { limit: 10, offset: 4995 })).map((o) => o.rowNumber).join(), "4996,4997,4998,4999,5000");
});

test("org B cannot import into, read or cite A's monitoring data", async () => {
  const { p, d } = await importCsv();
  await assert.rejects(importCsv(B.ctx, p.id), NotFoundError);
  await assert.rejects(monitoringRepo(db, B.ctx).get(d.id), NotFoundError);
  await assert.rejects(monitoringRepo(db, B.ctx).observations(d.id), NotFoundError);
  await assert.rejects(monitoringRepo(db, B.ctx).list(p.id), NotFoundError);
  const bProject = await projectsRepo(db, B.ctx).create({ name: "B" });
  const aObs = (await monitoringRepo(db, A.ctx).observations(d.id))[0];
  const draft = { detectorId: "x", detectorVersion: "1", origin: "rule" as const, severity: "low" as const, title: "t", explanation: "e", dedupeKey: "k", requirementIds: [] };
  await assert.rejects(findingsRepo(db, B.ctx).createMany(bProject.id, [{ ...draft, observationIds: [aObs.id] }]), NotFoundError);
  await assert.rejects(findingsRepo(db, B.ctx).createMany(bProject.id, [{ ...draft, datasetId: d.id }]), NotFoundError);
  await assert.rejects(findingsRepo(db, A.ctx).createMany(p.id, [{ ...draft, observationIds: [randomUUID()] }]), NotFoundError);
});

test("finding lifecycle: allowed transitions, dismissal needs a reason, history is append-only, org-scoped", async () => {
  const { p, d } = await importCsv();
  await findingsRepo(db, A.ctx).createMany(p.id, await detect(A.ctx, d));
  const f = findingsRepo(db, A.ctx);
  const id = (await f.list(p.id, { status: "open" }))[0].id;
  await assert.rejects(f.review(id, "dismissed"), /reason/);
  await assert.rejects(f.review(id, "open"), InvalidTransitionError);
  assert.equal((await f.review(id, "resolved", "fixed upstream")).status, "resolved");
  await assert.rejects(f.review(id, "dismissed", "x"), InvalidTransitionError);
  await f.review(id, "open");
  await f.review(id, "dismissed", "known sensor fault");
  const detail = (await f.get(id))!;
  assert.deepEqual(detail.reviews.map((r) => r.decision), ["resolved", "open", "dismissed"]);
  assert.equal(detail.status, "dismissed");
  assert.ok(!(await f.list(p.id, { status: "open" })).some((x) => x.id === id));
  await assert.rejects(findingsRepo(db, B.ctx).review(id, "open"), NotFoundError);
  assert.equal(await findingsRepo(db, B.ctx).get(id), null);
  for (const sql of ["UPDATE app.finding_reviews SET note='x'", "DELETE FROM app.finding_reviews", "TRUNCATE app.finding_reviews"]) await assert.rejects(client.query(sql), /append-only/);
});

test("reviewer can review and raise manual findings, but cannot import data or run detectors", async () => {
  const { p, d } = await importCsv();
  const reviewer = { ...A.ctx, role: "reviewer" as const };
  await assert.rejects(importCsv(reviewer, p.id), ForbiddenError);
  await assert.rejects(findingsRepo(db, reviewer).createMany(p.id, await detect(A.ctx, d)), ForbiddenError);
  const id = await findingsRepo(db, reviewer).addManual(p.id, { title: "Meter looks off", explanation: "Reading jumps in row 3.", severity: "medium", datasetId: d.id });
  const detail = (await findingsRepo(db, reviewer).get(id))!;
  assert.deepEqual([detail.origin, detail.detectorId, detail.datasetId], ["person", "manual", d.id]);
  assert.equal((await findingsRepo(db, reviewer).review(id, "resolved")).status, "resolved");
  await assert.rejects(findingsRepo(db, reviewer).addManual(p.id, { title: " ", explanation: "x", severity: "low" }), /required/);
});

test("manual findings cite requirements-free evidence of this project only", async () => {
  const { p } = await importCsv();
  const ev = evidenceRepo(db, A.ctx);
  const item = await ev.createItem(p.id, { category: "c", title: "t" });
  const v = await ev.addVersion(item.id, { fileId: (await mkFile(A.ctx)).id });
  const id = await findingsRepo(db, A.ctx).addManual(p.id, { title: "t", explanation: "e", severity: "low", evidenceFileIds: [v.id] });
  assert.deepEqual((await findingsRepo(db, A.ctx).get(id))!.evidenceFileIds, [v.id]);
  const other = await projectsRepo(db, A.ctx).create({ name: "other" });
  await assert.rejects(findingsRepo(db, A.ctx).addManual(other.id, { title: "t", explanation: "e", severity: "low", evidenceFileIds: [v.id] }), NotFoundError);
});
