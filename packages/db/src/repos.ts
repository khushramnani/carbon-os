import { and, desc, eq, isNull, or } from "drizzle-orm";
import { audit, type Db, NotFoundError, type OrgContext, requireWrite } from "./internal.ts";
import { auditEvents, methodologies, methodologyVersions, organizationMembers, organizations, profiles, projects } from "./schema.ts";

export { BudgetExceededError, ForbiddenError, InvalidTransitionError, NotFoundError, ValidationError, type Db, type OrgContext, type Role } from "./internal.ts";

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
// A demo organization is read-only for everyone, whatever their role.
export async function resolveContext(db: Db, userId: string, orgId: string): Promise<OrgContext | null> {
  const [m] = await db.select({ role: organizationMembers.role, isDemo: organizations.isDemo }).from(organizationMembers)
    .innerJoin(organizations, eq(organizations.id, organizationMembers.orgId))
    .where(and(eq(organizationMembers.userId, userId), eq(organizationMembers.orgId, orgId)));
  return m ? { userId, orgId, role: m.role, readOnly: m.isDemo } : null;
}

// Flip an organization to the read-only demo. Called by the seed script only.
export async function markDemo(db: Db, orgId: string) {
  await db.update(organizations).set({ isDemo: true }).where(eq(organizations.id, orgId));
}

export const DEMO_VIEWER_ID = "00000000-0000-4000-8000-0000000000ff";

// The public demo has no sign-up. Anonymous visitors get a Reviewer-role, read-only context for the demo org.
export async function demoContext(db: Db): Promise<OrgContext | null> {
  const [o] = await db.select({ id: organizations.id }).from(organizations).where(eq(organizations.isDemo, true)).limit(1);
  return o ? { userId: DEMO_VIEWER_ID, orgId: o.id, role: "reviewer", readOnly: true } : null;
}
export type ProjectInput = {
  name: string;
  developerOrganization?: string | null;
  startDate?: string | null;
  creditingPeriodStart?: string | null;
  creditingPeriodEnd?: string | null;
  methodologyVersionId?: string | null;
};

// A project may use a public methodology or its own org's private one, never another org's.
async function assertVersionVisible(db: Db, ctx: OrgContext, versionId?: string | null) {
  if (!versionId) return;
  const [v] = await db.select({ id: methodologyVersions.id }).from(methodologyVersions)
    .innerJoin(methodologies, eq(methodologies.id, methodologyVersions.methodologyId))
    .where(and(eq(methodologyVersions.id, versionId), or(isNull(methodologies.orgId), eq(methodologies.orgId, ctx.orgId))));
  if (!v) throw new NotFoundError("methodology version not found");
}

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
      await assertVersionVisible(db, ctx, input.methodologyVersionId);
      return db.transaction(async (tx) => {
        const [p] = await tx.insert(projects).values({ ...input, orgId: ctx.orgId, createdBy: ctx.userId }).returning();
        await audit(tx, ctx, "project.created", "project", p.id);
        return p;
      });
    },
    async update(id: string, input: Partial<ProjectInput>) {
      requireWrite(ctx);
      await assertVersionVisible(db, ctx, input.methodologyVersionId);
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
