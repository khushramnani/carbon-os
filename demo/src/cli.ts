// Usage: MIGRATION_DATABASE_URL=postgres://... pnpm --filter @carbonos/demo seed
// Run AFTER migrations. Does nothing if a demo organization already exists. Untested against a real database yet.
import { drizzle } from "drizzle-orm/node-postgres";
import pg from "pg";
import type { Db } from "@carbonos/db";
import { seedDemo } from "./seed.ts";

const url = process.env.MIGRATION_DATABASE_URL;
if (!url) throw new Error("MIGRATION_DATABASE_URL is required");
const pool = new pg.Pool({ connectionString: url });
try {
  const r = await seedDemo(drizzle(pool) as unknown as Db);
  console.log(r.created ? `Seeded demo organization ${r.orgId}` : `Demo organization already exists (${r.orgId}); nothing changed`);
} finally {
  await pool.end();
}
