import test from "node:test";
import assert from "node:assert/strict";
import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import { randomUUID } from "node:crypto";
import { auditRepo, ForbiddenError, projectsRepo, resolveContext, signUp, type OrgContext } from "./index.ts";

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

test("sign-up creates an owner membership and an audit event", async () => {
  assert.equal(A.ctx.role, "owner");
  assert.deepEqual((await auditRepo(db, A.ctx).list()).map((e) => e.action), ["org.created"]);
});

test("a user cannot resolve a context for an org they do not belong to", async () => {
  assert.equal(await resolveContext(db, A.ctx.userId, B.org.id), null);
});

test("org B cannot read, update or archive org A's project", async () => {
  const p = await projectsRepo(db, A.ctx).create({ name: "GreenWells" });
  const b = projectsRepo(db, B.ctx);
  assert.equal(await b.get(p.id), null);
  assert.equal((await b.list({ includeArchived: true })).length, 0);
  assert.equal(await b.update(p.id, { name: "hijack" }), null);
  assert.equal(await b.archive(p.id), null);
  assert.equal((await projectsRepo(db, A.ctx).get(p.id))?.name, "GreenWells");
});

test("a forged orgId in the context only reaches rows of that org, never org A's", async () => {
  const forged: OrgContext = { ...B.ctx, orgId: B.org.id };
  assert.equal((await projectsRepo(db, forged).list()).length, 0);
});

test("reviewer is read-only, member can write", async () => {
  const p = await projectsRepo(db, A.ctx).create({ name: "RO" });
  const reviewer = { ...A.ctx, role: "reviewer" as const };
  await assert.rejects(projectsRepo(db, reviewer).create({ name: "x" }), ForbiddenError);
  await assert.rejects(projectsRepo(db, reviewer).archive(p.id), ForbiddenError);
  assert.ok(await projectsRepo(db, reviewer).get(p.id));
  assert.ok(await projectsRepo(db, { ...A.ctx, role: "member" }).update(p.id, { name: "RW" }));
});

test("archive hides from list, keeps the row, blocks further edits, and is audited", async () => {
  const r = projectsRepo(db, A.ctx);
  const p = await r.create({ name: "Old" });
  await r.archive(p.id);
  assert.ok(!(await r.list()).some((x) => x.id === p.id));
  assert.ok((await r.list({ includeArchived: true })).some((x) => x.id === p.id));
  assert.equal(await r.update(p.id, { name: "nope" }), null);
  assert.ok((await auditRepo(db, A.ctx).list()).some((e) => e.action === "project.archived" && e.entityId === p.id));
});

test("audit events cannot be updated, deleted or truncated", async () => {
  for (const sql of ["UPDATE app.audit_events SET action='x'", "DELETE FROM app.audit_events", "TRUNCATE app.audit_events"])
    await assert.rejects(client.query(sql), /append-only/);
});

test("audit log is org-scoped", async () => {
  assert.ok((await auditRepo(db, B.ctx).list()).every((e) => e.orgId === B.org.id));
});
