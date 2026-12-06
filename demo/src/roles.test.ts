import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import { type Db, demoContext, projectsRepo } from "@carbonos/db";
import { seedDemo } from "./seed.ts";

// Proves the deployment SQL (packages/db/roles.sql): the runtime role can do everything the app does, other roles can do nothing.
const client = new PGlite();
const raw = drizzle(client);
await migrate(raw, { migrationsFolder: "../packages/db/migrations" });
await client.exec("CREATE ROLE anon NOLOGIN; CREATE ROLE authenticated NOLOGIN;"); // Supabase's API roles
const roles = readFileSync("../packages/db/roles.sql", "utf8");
await client.exec(roles);
await client.exec(roles); // idempotent: running it again must not fail
const db = raw as unknown as Db;

test("as carbonos_app, the whole seed and the repositories work under RLS", async () => {
  await client.exec("SET ROLE carbonos_app");
  try {
    const r = await seedDemo(db);
    assert.equal(r.created, true);
    const ctx = (await demoContext(db))!;
    assert.equal((await projectsRepo(db, ctx).list()).length, 1);
  } finally { await client.exec("RESET ROLE"); }
});

test("as carbonos_app, append-only tables cannot be changed or truncated", async () => {
  await client.exec("SET ROLE carbonos_app");
  try {
    for (const sql of ["UPDATE app.audit_events SET action = 'x'", "DELETE FROM app.audit_events", "TRUNCATE app.audit_events", "UPDATE app.finding_reviews SET note = 'x'", "DELETE FROM app.finding_reviews"])
      await assert.rejects(client.query(sql), /permission denied/, sql);
  } finally { await client.exec("RESET ROLE"); }
});

test("anon and authenticated (Supabase's API roles) cannot see or touch anything in schema app", async () => {
  for (const role of ["anon", "authenticated"]) {
    await client.exec(`SET ROLE ${role}`);
    try {
      await assert.rejects(client.query("SELECT * FROM app.projects"), /permission denied/, role);
      await assert.rejects(client.query("INSERT INTO app.organizations (name) VALUES ('x')"), /permission denied/, role);
    } finally { await client.exec("RESET ROLE"); }
  }
});

test("a role with table grants but no policy still sees no rows (RLS is the second layer)", async () => {
  await client.exec("CREATE ROLE sneaky NOLOGIN; GRANT USAGE ON SCHEMA app TO sneaky; GRANT SELECT ON app.projects TO sneaky;");
  await client.exec("SET ROLE sneaky");
  try { assert.equal((await client.query("SELECT * FROM app.projects")).rows.length, 0); } finally { await client.exec("RESET ROLE"); }
});
