import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import {
  applicabilityRepo, candidateChunks, coverageInputs, evidenceRepo, findingsRepo, ForbiddenError, linksRepo, NotFoundError,
  projectsRepo, resolveContext, signUp,
} from "./index.ts";
import { documentChunks, files, methodologies, methodologyRequirements, methodologyVersions } from "./schema.ts";

const db = drizzle(new PGlite());
await migrate(db, { migrationsFolder: "./migrations" });

const mkOrg = async (name: string) => {
  const userId = randomUUID();
  const org = await signUp(db, { userId, displayName: name, orgName: name });
  return { org, ctx: (await resolveContext(db, userId, org.id))! };
};
const A = await mkOrg("A");
const B = await mkOrg("B");

const mkMethodology = async (orgId: string | null) => {
  const [m] = await db.insert(methodologies).values({ orgId, name: "M", visibility: orgId ? "private" : "public" }).returning();
  const [v] = await db.insert(methodologyVersions).values({ methodologyId: m.id, versionLabel: "1.0", createdBy: randomUUID() }).returning();
  const mk = async (title: string, extra: object = {}) => (await db.insert(methodologyRequirements).values({
    versionId: v.id, title, category: "monitoring", obligation: "mandatory", sourcePage: 1, sourceText: `${title} source text`, dedupeKey: randomUUID(), ...extra,
  }).returning())[0];
  return { v, mk };
};
const mkFile = async (ctx: { orgId: string; userId: string }) =>
  (await db.insert(files).values({ orgId: ctx.orgId, storageKey: randomUUID(), sha256: "x", mimeType: "application/pdf", sizeBytes: 1, uploaderId: ctx.userId }).returning())[0];

const pub = await mkMethodology(null);
const reqWell = await pub.mk("Well plugging certificate");
const reqRec = await pub.mk("Retain records");
const reqRejected = await pub.mk("Rejected one", { reviewStatus: "rejected" });
const project = await projectsRepo(db, A.ctx).create({ name: "P", methodologyVersionId: pub.v.id });

test("a project cannot use another org's private methodology version", async () => {
  const priv = await mkMethodology(B.org.id);
  await assert.rejects(projectsRepo(db, A.ctx).create({ name: "x", methodologyVersionId: priv.v.id }), NotFoundError);
  assert.ok(await projectsRepo(db, B.ctx).create({ name: "ok", methodologyVersionId: priv.v.id }));
});

test("evidence versions: replacing keeps history, exactly one current, supersedes chain", async () => {
  const ev = evidenceRepo(db, A.ctx);
  const item = await ev.createItem(project.id, { category: "permits", title: "Plugging cert" });
  const f1 = await mkFile(A.ctx), f2 = await mkFile(A.ctx);
  const v1 = await ev.addVersion(item.id, { fileId: f1.id });
  const v2 = await ev.addVersion(item.id, { fileId: f2.id });
  assert.deepEqual([v1.versionNo, v2.versionNo, v2.supersedesId], [1, 2, v1.id]);
  const hist = await ev.history(item.id);
  assert.deepEqual(hist.map((h) => [h.versionNo, h.isCurrent]), [[2, true], [1, false]]);
  assert.equal((await ev.listItems(project.id)).length, 1);
  assert.equal((await ev.listItems(project.id))[0].current.id, v2.id);
});

test("org B cannot touch org A's evidence, files or projects", async () => {
  const item = await evidenceRepo(db, A.ctx).createItem(project.id, { category: "c", title: "t" });
  const fB = await mkFile(B.ctx), fA = await mkFile(A.ctx);
  await assert.rejects(evidenceRepo(db, B.ctx).addVersion(item.id, { fileId: fB.id }), NotFoundError);
  await assert.rejects(evidenceRepo(db, B.ctx).history(item.id), NotFoundError);
  await assert.rejects(evidenceRepo(db, B.ctx).createItem(project.id, { category: "c", title: "t" }), NotFoundError);
  await assert.rejects(evidenceRepo(db, A.ctx).addVersion(item.id, { fileId: fB.id }), NotFoundError); // B's file
  assert.ok(await evidenceRepo(db, A.ctx).addVersion(item.id, { fileId: fA.id }));
  await assert.rejects(linksRepo(db, B.ctx).list(project.id), NotFoundError);
  await assert.rejects(applicabilityRepo(db, B.ctx).list(project.id), NotFoundError);
});

test("applicability: write role needed, requirement must belong to the project's version and not be rejected", async () => {
  const a = applicabilityRepo(db, A.ctx);
  assert.equal((await a.decide(project.id, reqWell.id, "applicable", "why")).applicability, "applicable");
  assert.equal((await a.decide(project.id, reqWell.id, "not_applicable")).applicability, "not_applicable"); // upsert
  assert.equal((await a.list(project.id)).length, 1);
  await assert.rejects(a.decide(project.id, reqRejected.id, "applicable"), NotFoundError);
  const other = await mkMethodology(null);
  await assert.rejects(a.decide(project.id, (await other.mk("elsewhere")).id, "applicable"), NotFoundError);
  await assert.rejects(applicabilityRepo(db, { ...A.ctx, role: "reviewer" }).decide(project.id, reqRec.id, "applicable"), ForbiddenError);
});

const setup = async () => {
  const p = await projectsRepo(db, A.ctx).create({ name: "Cov", methodologyVersionId: pub.v.id });
  const ev = evidenceRepo(db, A.ctx);
  const item = await ev.createItem(p.id, { category: "permits", title: "Doc" });
  const file = await mkFile(A.ctx);
  const v1 = await ev.addVersion(item.id, { fileId: file.id });
  return { p, ev, item, file, v1 };
};

test("candidate search: current evidence of this project only, ranked, org-scoped", async () => {
  const { p, ev, item, file } = await setup();
  await db.insert(documentChunks).values([
    { fileId: file.id, chunkIndex: 0, firstPage: 1, lastPage: 1, text: "The well plugging certificate was issued by the state regulator." },
    { fileId: file.id, chunkIndex: 1, firstPage: 2, lastPage: 2, text: "Unrelated cafeteria menu for the staff." },
  ]);
  const hits = await candidateChunks(db, A.ctx, p.id, reqWell.id);
  assert.equal(hits.length, 1);
  assert.match(hits[0].text, /plugging certificate/);
  const other = await projectsRepo(db, A.ctx).create({ name: "Other", methodologyVersionId: pub.v.id });
  assert.equal((await candidateChunks(db, A.ctx, other.id, reqWell.id)).length, 0);
  await assert.rejects(candidateChunks(db, B.ctx, p.id, reqWell.id), NotFoundError);
  await ev.addVersion(item.id, { fileId: (await mkFile(A.ctx)).id }); // old file no longer current
  assert.equal((await candidateChunks(db, A.ctx, p.id, reqWell.id)).length, 0);
});

test("links: suggestions dedupe, review decides once, reviewer may review but not add, org-scoped", async () => {
  const { p, v1 } = await setup();
  const links = linksRepo(db, A.ctx);
  const s = { requirementId: reqWell.id, evidenceFileId: v1.id, quote: "The certificate was issued on 3 May.", quoteVerified: true, sourcePage: 1 };
  assert.equal(await links.suggest(p.id, [s, s]), 1);
  assert.equal(await links.suggest(p.id, [s]), 0); // re-run
  const [link] = await links.list(p.id);
  assert.equal(link.status, "pending_review");
  assert.equal(link.origin, "ai");
  assert.equal(await linksRepo(db, B.ctx).review(link.id, "accepted"), null);
  const reviewer = linksRepo(db, { ...A.ctx, role: "reviewer" });
  await assert.rejects(reviewer.suggest(p.id, [{ ...s, quote: "other quote text here" }]), ForbiddenError);
  assert.equal((await reviewer.review(link.id, "accepted"))?.status, "accepted");
  assert.equal(await links.review(link.id, "rejected"), null); // already decided
  await assert.rejects(links.suggest(p.id, [{ ...s, requirementId: reqRejected.id }]), NotFoundError);
  const manual = await links.addManual(p.id, { requirementId: reqRec.id, evidenceFileId: v1.id, quote: "Records are retained 7 years." });
  assert.equal(manual?.status, "accepted");
  assert.equal(manual?.origin, "person");
});

test("coverage inputs: counts accepted and suggested on CURRENT evidence only; replaced evidence needs re-linking", async () => {
  const { p, ev, item, v1 } = await setup();
  const a = applicabilityRepo(db, A.ctx), links = linksRepo(db, A.ctx);
  await a.decide(p.id, reqWell.id, "applicable");
  await a.decide(p.id, reqRec.id, "not_applicable");
  await links.suggest(p.id, [{ requirementId: reqWell.id, evidenceFileId: v1.id, quote: "quote one for cert", quoteVerified: true }]);
  await links.review((await links.list(p.id))[0].id, "accepted");
  const rows = async () => Object.fromEntries((await coverageInputs(db, A.ctx, p.id)).map((r) => [r.title, r]));
  let r = await rows();
  assert.deepEqual([r["Well plugging certificate"].accepted, r["Well plugging certificate"].applicability, r["Retain records"].applicability], [1, "applicable", "not_applicable"]);
  assert.equal(Object.keys(r).includes("Rejected one"), false);
  await ev.addVersion(item.id, { fileId: (await mkFile(A.ctx)).id });
  r = await rows();
  assert.equal(r["Well plugging certificate"].accepted, 0);
});

test("findings: idempotent on dedupeKey, requirement ids validated, write role needed, org-scoped", async () => {
  const { p } = await setup();
  const f = findingsRepo(db, A.ctx);
  const draft = { detectorId: "missing_evidence", detectorVersion: "1", origin: "rule" as const, severity: "high" as const, title: "t", explanation: "e", dedupeKey: "missing_evidence:1", requirementIds: [reqWell.id] };
  assert.equal(await f.createMany(p.id, [draft]), 1);
  assert.equal(await f.createMany(p.id, [draft]), 0);
  assert.equal((await f.list(p.id)).length, 1);
  await assert.rejects(f.createMany(p.id, [{ ...draft, dedupeKey: "k2", requirementIds: [reqRejected.id] }]), NotFoundError);
  await assert.rejects(findingsRepo(db, { ...A.ctx, role: "reviewer" }).createMany(p.id, [draft]), ForbiddenError);
  await assert.rejects(findingsRepo(db, B.ctx).list(p.id), NotFoundError);
});
