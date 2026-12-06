import { and, desc, eq, isNull } from "drizzle-orm";
import type { PgDatabase } from "drizzle-orm/pg-core";
import { auditEvents, organizationMembers, organizations, profiles, projects } from "./schema.ts";

// ponytail: only this module touches tables; callers get repositories bound to an OrgContext, never the raw client.
export type Db = PgDatabase<any, any, any>;
export type Role = "owner" | "member" | "reviewer";
export type OrgContext = { userId: string; orgId: string; role: Role };

export class ForbiddenError extends Error {}

const canWrite = (ctx: OrgContext) => ctx.role === "owner" || ctx.role === "member";
const requireWrite = (ctx: OrgContext) => { if (!canWrite(ctx)) throw new ForbiddenError("role cannot write"); };

async function audit(tx: Db, ctx: OrgContext, action: string, entityType: string, entityId: string, metadata?: unknown) {
  await tx.insert(auditEvents).values({ orgId: ctx.orgId, actorId: ctx.userId, action, entityType, entityId, metadata });
}

// Sign-up: profile + organization + owner membership + audit, in one transaction.
export async function signUp(db: Db, input: { userId: string; displayName: string; orgName: string }) {
  return db.transaction(async (tx) => {
    await tx.insert(profiles).values({ userId: input.userId, displayName: input.displayName });
    const [org] = await tx.insert(organizations).values({ name: input.orgName }).returning();
    await tx.insert(organizationMembers).values({ orgId: org.id, userId: input.userId, role: "owner" });
    await audit(tx, { userId: input.userId, orgId: org.id, role: "owner" }, "org.created", "organization", org.id);
    return org;
  });
}

// Build the context from the database, never from client-supplied role claims.
export async function resolveContext(db: Db, userId: string, orgId: string): Promise<OrgContext | null> {
  const [m] = await db.select().from(organizationMembers)
    .where(and(eq(organizationMembers.userId, userId), eq(organizationMembers.orgId, orgId)));
  return m ? { userId, orgId, role: m.role } : null;
}

export type ProjectInput = {
  name: string;
  developerOrganization?: string | null;
  startDate?: string | null;
  creditingPeriodStart?: string | null;
  creditingPeriodEnd?: string | null;
};

export function projectsRepo(db: Db, ctx: OrgContext) {
  const mine = eq(projects.orgId, ctx.orgId);
  return {
    list: (opts: { includeArchived?: boolean } = {}) =>
      db.select().from(projects).where(opts.includeArchived ? mine : and(mine, isNull(projects.archivedAt))).orderBy(desc(projects.createdAt)),
    async get(id: string) {
      const [p] = await db.select().from(projects).where(and(mine, eq(projects.id, id)));
      return p ?? null;
    },
    async create(input: ProjectInput) {
      requireWrite(ctx);
      return db.transaction(async (tx) => {
        const [p] = await tx.insert(projects).values({ ...input, orgId: ctx.orgId, createdBy: ctx.userId }).returning();
        await audit(tx, ctx, "project.created", "project", p.id);
        return p;
      });
    },
    async update(id: string, input: Partial<ProjectInput>) {
      requireWrite(ctx);
      return db.transaction(async (tx) => {
        const [p] = await tx.update(projects).set(input)
          .where(and(mine, eq(projects.id, id), isNull(projects.archivedAt))).returning();
        if (p) await audit(tx, ctx, "project.updated", "project", id, { fields: Object.keys(input) });
        return p ?? null;
      });
    },
    // Archive replaces DELETE: records are immutable history.
    async archive(id: string) {
      requireWrite(ctx);
      return db.transaction(async (tx) => {
        const [p] = await tx.update(projects).set({ archivedAt: new Date() })
          .where(and(mine, eq(projects.id, id), isNull(projects.archivedAt))).returning();
        if (p) await audit(tx, ctx, "project.archived", "project", id);
        return p ?? null;
      });
    },
  };
}

export const auditRepo = (db: Db, ctx: OrgContext) => ({
  list: (limit = 100) => db.select().from(auditEvents).where(eq(auditEvents.orgId, ctx.orgId)).orderBy(desc(auditEvents.id)).limit(limit),
});
