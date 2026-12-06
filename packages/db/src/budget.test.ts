import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import { aiBudgetRepo, BudgetExceededError, ForbiddenError, resolveContext, signUp, ValidationError } from "./index.ts";

const db = drizzle(new PGlite());
await migrate(db, { migrationsFolder: "./migrations" });
const mk = async () => { const userId = randomUUID(); const o = await signUp(db, { userId, displayName: "x", orgName: "x" }); return (await resolveContext(db, userId, o.id))!; };
const A = await mk(), B = await mk();

test("reservations accumulate and stop at the ceiling without moving the count", async () => {
  const b = aiBudgetRepo(db, A, 1000);
  assert.equal(await b.reserve(400), 400);
  assert.equal(await b.reserve(500), 900);
  await assert.rejects(b.reserve(200), BudgetExceededError); // 1100 > 1000
  assert.equal(await b.reserve(100), 1000); // the failed attempt did not consume anything
  await assert.rejects(b.reserve(1), BudgetExceededError);
});

test("budgets are per organization and per UTC day", async () => {
  assert.equal(await aiBudgetRepo(db, B, 1000).reserve(900), 900);
  const tomorrow = new Date(Date.now() + 86_400_000);
  assert.equal(await aiBudgetRepo(db, A, 1000).reserve(900, tomorrow), 900);
});

test("concurrent reservations cannot overspend", async () => {
  const C = await mk();
  const b = aiBudgetRepo(db, C, 500);
  const results = await Promise.allSettled(Array.from({ length: 12 }, () => b.reserve(100)));
  assert.equal(results.filter((r) => r.status === "fulfilled").length, 5);
  assert.ok(results.filter((r) => r.status === "rejected").every((r: any) => r.reason instanceof BudgetExceededError));
});

test("invalid amounts, oversized requests and read-only orgs are refused", async () => {
  const b = aiBudgetRepo(db, await mk(), 1000);
  for (const bad of [0, -5, 1.5, Number.NaN]) await assert.rejects(b.reserve(bad), ValidationError);
  await assert.rejects(b.reserve(1001), BudgetExceededError); // bigger than a whole day, even on a fresh org
  await assert.rejects(aiBudgetRepo(db, { ...A, readOnly: true }, 1000).reserve(1), ForbiddenError);
});
