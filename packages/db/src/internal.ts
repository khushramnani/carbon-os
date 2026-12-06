import type { PgDatabase } from "drizzle-orm/pg-core";
import { auditEvents } from "./schema.ts";

// ponytail: only the repo modules touch tables; callers get repositories bound to an OrgContext, never the raw client.
export type Db = PgDatabase<any, any, any>;
export type Role = "owner" | "member" | "reviewer";
export type OrgContext = { userId: string; orgId: string; role: Role; readOnly?: boolean };

export class ForbiddenError extends Error {}
export class NotFoundError extends Error {}
export class InvalidTransitionError extends Error {}
// Messages of these are written by us and safe to show to the user. Anything else is an internal error.
export class ValidationError extends Error {}
export class BudgetExceededError extends Error {}

// Review actions are open to every role, but never in a read-only (demo) organization.
export const requireMember = (ctx: OrgContext) => {
  if (ctx.readOnly) throw new ForbiddenError("this organization is read-only");
};

export const requireWrite = (ctx: OrgContext) => {
  requireMember(ctx);
  if (ctx.role !== "owner" && ctx.role !== "member") throw new ForbiddenError("role cannot write");
};

export async function audit(tx: Db, ctx: OrgContext, action: string, entityType: string, entityId: string, metadata?: unknown) {
  await tx.insert(auditEvents).values({ orgId: ctx.orgId, actorId: ctx.userId, action, entityType, entityId, metadata });
}
