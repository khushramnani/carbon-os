import { and, asc, desc, eq, isNull, ne, sql } from "drizzle-orm";
import { audit, type Db, NotFoundError, type OrgContext, requireWrite } from "./internal.ts";
import {
  evidenceFiles, evidenceItems, files, findingRequirements, findings, methodologyRequirements,
  projectRequirements, projects, requirementEvidenceLinks,
} from "./schema.ts";

const sha256Hex = async (s: string) =>
  [...new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s)))].map((b) => b.toString(16).padStart(2, "0")).join("");

async function getProject(db: Db, ctx: OrgContext, projectId: string) {
  const [p] = await db.select().from(projects).where(and(eq(projects.id, projectId), eq(projects.orgId, ctx.orgId)));
  if (!p) throw new NotFoundError("project not found");
  return p;
}

// Requirements the project may reference: those of its methodology version that were not rejected in review.
async function requirementIdsFor(db: Db, versionId: string | null) {
  if (!versionId) return new Set<string>();
  const rows = await db.select({ id: methodologyRequirements.id }).from(methodologyRequirements)
    .where(and(eq(methodologyRequirements.versionId, versionId), ne(methodologyRequirements.reviewStatus, "rejected")));
  return new Set(rows.map((r: { id: string }) => r.id));
}

export function evidenceRepo(db: Db, ctx: OrgContext) {
  return {
    async createItem(projectId: string, input: { category: string; title: string }) {
      requireWrite(ctx);
      await getProject(db, ctx, projectId);
      return db.transaction(async (tx) => {
        const [item] = await tx.insert(evidenceItems).values({ ...input, orgId: ctx.orgId, projectId, createdBy: ctx.userId }).returning();
        await audit(tx, ctx, "evidence.item_created", "evidence_item", item.id);
        return item;
      });
    },
    // Replacing evidence adds a version and keeps the old one. Exactly one version is current.
    async addVersion(itemId: string, input: { fileId: string; periodStart?: string | null; periodEnd?: string | null }) {
      requireWrite(ctx);
      return db.transaction(async (tx) => {
        const [item] = await tx.select().from(evidenceItems)
          .where(and(eq(evidenceItems.id, itemId), eq(evidenceItems.orgId, ctx.orgId), isNull(evidenceItems.archivedAt))).for("update");
        if (!item) throw new NotFoundError("evidence item not found");
        const [file] = await tx.select({ id: files.id }).from(files).where(and(eq(files.id, input.fileId), eq(files.orgId, ctx.orgId)));
        if (!file) throw new NotFoundError("file not found");
        const [current] = await tx.select().from(evidenceFiles).where(and(eq(evidenceFiles.itemId, itemId), eq(evidenceFiles.isCurrent, true)));
        if (current) await tx.update(evidenceFiles).set({ isCurrent: false }).where(eq(evidenceFiles.id, current.id));
        const [v] = await tx.insert(evidenceFiles).values({
          itemId, fileId: input.fileId, versionNo: (current?.versionNo ?? 0) + 1, supersedesId: current?.id ?? null,
          periodStart: input.periodStart, periodEnd: input.periodEnd, createdBy: ctx.userId,
        }).returning();
        await audit(tx, ctx, "evidence.version_added", "evidence_file", v.id, { itemId, versionNo: v.versionNo });
        return v;
      });
    },
    async listItems(projectId: string) {
      await getProject(db, ctx, projectId);
      return db.select({ item: evidenceItems, current: evidenceFiles }).from(evidenceItems)
        .innerJoin(evidenceFiles, and(eq(evidenceFiles.itemId, evidenceItems.id), eq(evidenceFiles.isCurrent, true)))
        .where(and(eq(evidenceItems.projectId, projectId), eq(evidenceItems.orgId, ctx.orgId), isNull(evidenceItems.archivedAt)))
        .orderBy(asc(evidenceItems.category), asc(evidenceItems.title));
    },
    async history(itemId: string) {
      const [item] = await db.select().from(evidenceItems).where(and(eq(evidenceItems.id, itemId), eq(evidenceItems.orgId, ctx.orgId)));
      if (!item) throw new NotFoundError("evidence item not found");
      return db.select().from(evidenceFiles).where(eq(evidenceFiles.itemId, itemId)).orderBy(desc(evidenceFiles.versionNo));
    },
  };
}

export function applicabilityRepo(db: Db, ctx: OrgContext) {
  return {
    async decide(projectId: string, requirementId: string, applicability: "applicable" | "not_applicable", rationale?: string) {
      requireWrite(ctx);
      const p = await getProject(db, ctx, projectId);
      if (!(await requirementIdsFor(db, p.methodologyVersionId)).has(requirementId)) throw new NotFoundError("requirement not found");
      return db.transaction(async (tx) => {
        const [row] = await tx.insert(projectRequirements)
          .values({ projectId, requirementId, applicability, rationale, decidedBy: ctx.userId })
          .onConflictDoUpdate({ target: [projectRequirements.projectId, projectRequirements.requirementId],
            set: { applicability, rationale, decidedBy: ctx.userId, decidedAt: new Date() } }).returning();
        await audit(tx, ctx, "applicability.decided", "project_requirement", `${projectId}:${requirementId}`, { applicability });
        return row;
      });
    },
    async list(projectId: string) {
      await getProject(db, ctx, projectId);
      return db.select().from(projectRequirements).where(eq(projectRequirements.projectId, projectId));
    },
  };
}

export type LinkSuggestion = { requirementId: string; evidenceFileId: string; chunkId?: string | null; sourcePage?: number | null; quote: string; quoteVerified: boolean; rationale?: string };

export function linksRepo(db: Db, ctx: OrgContext) {
  async function checked(projectId: string, requirementId: string, evidenceFileId: string) {
    const p = await getProject(db, ctx, projectId);
    if (!(await requirementIdsFor(db, p.methodologyVersionId)).has(requirementId)) throw new NotFoundError("requirement not found");
    const [ef] = await db.select({ id: evidenceFiles.id }).from(evidenceFiles)
      .innerJoin(evidenceItems, eq(evidenceItems.id, evidenceFiles.itemId))
      .where(and(eq(evidenceFiles.id, evidenceFileId), eq(evidenceItems.projectId, projectId), eq(evidenceItems.orgId, ctx.orgId)));
    if (!ef) throw new NotFoundError("evidence not found");
  }
  return {
    // AI suggestions arrive unreviewed. Re-running the matcher cannot create duplicates.
    async suggest(projectId: string, suggestions: LinkSuggestion[], aiRunId?: string | null) {
      requireWrite(ctx);
      let created = 0;
      for (const s of suggestions) await checked(projectId, s.requirementId, s.evidenceFileId);
      await db.transaction(async (tx) => {
        for (const s of suggestions) {
          const [row] = await tx.insert(requirementEvidenceLinks).values({
            projectId, requirementId: s.requirementId, evidenceFileId: s.evidenceFileId, chunkId: s.chunkId, sourcePage: s.sourcePage,
            quote: s.quote, quoteVerified: s.quoteVerified, rationale: s.rationale, origin: "ai", aiRunId,
            dedupeKey: await sha256Hex(s.quote),
          }).onConflictDoNothing().returning({ id: requirementEvidenceLinks.id });
          if (row) { created++; await audit(tx, ctx, "link.suggested", "link", row.id); }
        }
      });
      return created;
    },
    // A person linking evidence by hand is itself the decision, so it starts accepted.
    async addManual(projectId: string, input: { requirementId: string; evidenceFileId: string; quote: string; sourcePage?: number | null; rationale?: string }) {
      requireWrite(ctx);
      await checked(projectId, input.requirementId, input.evidenceFileId);
      return db.transaction(async (tx) => {
        const [row] = await tx.insert(requirementEvidenceLinks).values({
          ...input, projectId, origin: "person", status: "accepted", reviewedBy: ctx.userId, reviewedAt: new Date(),
          dedupeKey: await sha256Hex(input.quote),
        }).onConflictDoNothing().returning();
        if (row) await audit(tx, ctx, "link.added", "link", row.id);
        return row ?? null;
      });
    },
    // Any member of the org, including a Reviewer, may decide a pending suggestion. Decided links are not overwritten.
    async review(linkId: string, decision: "accepted" | "rejected") {
      return db.transaction(async (tx) => {
        const [mine] = await tx.select({ id: requirementEvidenceLinks.id }).from(requirementEvidenceLinks)
          .innerJoin(projects, eq(projects.id, requirementEvidenceLinks.projectId))
          .where(and(eq(requirementEvidenceLinks.id, linkId), eq(projects.orgId, ctx.orgId)));
        if (!mine) return null;
        const [row] = await tx.update(requirementEvidenceLinks)
          .set({ status: decision, reviewedBy: ctx.userId, reviewedAt: new Date() })
          .where(and(eq(requirementEvidenceLinks.id, linkId), eq(requirementEvidenceLinks.status, "pending_review"))).returning();
        if (row) await audit(tx, ctx, `link.${decision}`, "link", linkId);
        return row ?? null;
      });
    },
    async list(projectId: string) {
      await getProject(db, ctx, projectId);
      return db.select().from(requirementEvidenceLinks).where(eq(requirementEvidenceLinks.projectId, projectId)).orderBy(asc(requirementEvidenceLinks.createdAt));
    },
  };
}

// Per-requirement inputs for the coverage formula. Only links on the CURRENT version of an evidence item count:
// replaced evidence has to be re-linked, so an old accepted link cannot vouch for a new file.
export async function coverageInputs(db: Db, ctx: OrgContext, projectId: string) {
  const p = await getProject(db, ctx, projectId);
  if (!p.methodologyVersionId) return [];
  const reqs = await db.select({ id: methodologyRequirements.id, code: methodologyRequirements.code, title: methodologyRequirements.title, obligation: methodologyRequirements.obligation })
    .from(methodologyRequirements)
    .where(and(eq(methodologyRequirements.versionId, p.methodologyVersionId), ne(methodologyRequirements.reviewStatus, "rejected")))
    .orderBy(asc(methodologyRequirements.sourcePage));
  const decided = await db.select().from(projectRequirements).where(eq(projectRequirements.projectId, projectId));
  const links = await db.select({ requirementId: requirementEvidenceLinks.requirementId, status: requirementEvidenceLinks.status })
    .from(requirementEvidenceLinks)
    .innerJoin(evidenceFiles, and(eq(evidenceFiles.id, requirementEvidenceLinks.evidenceFileId), eq(evidenceFiles.isCurrent, true)))
    .where(eq(requirementEvidenceLinks.projectId, projectId));
  return reqs.map((r: any) => ({
    requirementId: r.id as string, code: r.code as string | null, title: r.title as string, obligation: r.obligation as "mandatory" | "conditional" | "optional",
    applicability: (decided.find((d: any) => d.requirementId === r.id)?.applicability ?? null) as "applicable" | "not_applicable" | null,
    accepted: links.filter((l: any) => l.requirementId === r.id && l.status === "accepted").length,
    suggested: links.filter((l: any) => l.requirementId === r.id && l.status === "pending_review").length,
  }));
}

// Postgres full-text search picks candidate chunks per requirement from CURRENT evidence in this project only.
// The model then judges just these. // ponytail: pgvector can replace this step later.
export async function candidateChunks(db: Db, ctx: OrgContext, projectId: string, requirementId: string, limit = 5) {
  const p = await getProject(db, ctx, projectId);
  const [req] = await db.select().from(methodologyRequirements).where(eq(methodologyRequirements.id, requirementId));
  if (!req || !(await requirementIdsFor(db, p.methodologyVersionId)).has(requirementId)) throw new NotFoundError("requirement not found");
  const words = [...new Set(`${req.title} ${req.category} ${req.expectedEvidence ?? ""}`.toLowerCase().match(/[a-z0-9]{3,}/g) ?? [])].slice(0, 12);
  if (!words.length) return [];
  const res: any = await db.execute(sql`
    SELECT c.id AS "chunkId", ef.id AS "evidenceFileId", c.file_id AS "fileId", c.first_page AS "firstPage", c.last_page AS "lastPage", c.text AS text,
           ts_rank(to_tsvector('english', c.text), q) AS rank
    FROM app.document_chunks c
    JOIN app.evidence_files ef ON ef.file_id = c.file_id AND ef.is_current
    JOIN app.evidence_items ei ON ei.id = ef.item_id AND ei.project_id = ${projectId} AND ei.org_id = ${ctx.orgId} AND ei.archived_at IS NULL
    CROSS JOIN to_tsquery('english', ${words.join(" | ")}) q
    WHERE to_tsvector('english', c.text) @@ q
    ORDER BY rank DESC, c.id LIMIT ${limit}`);
  return (res.rows ?? res) as { chunkId: string; evidenceFileId: string; fileId: string; firstPage: number; lastPage: number; text: string; rank: number }[];
}

export type FindingDraft = {
  detectorId: string; detectorVersion: string; origin: "rule" | "statistic" | "ai" | "person"; severity: "high" | "medium" | "low";
  title: string; explanation: string; dedupeKey: string; requirementIds: string[];
};

// The one place findings are written. Re-running a detector cannot create the same finding twice.
export function findingsRepo(db: Db, ctx: OrgContext) {
  return {
    async createMany(projectId: string, drafts: FindingDraft[]) {
      requireWrite(ctx);
      const p = await getProject(db, ctx, projectId);
      const allowed = await requirementIdsFor(db, p.methodologyVersionId);
      for (const d of drafts) if (d.requirementIds.some((id) => !allowed.has(id))) throw new NotFoundError("requirement not found");
      let created = 0;
      await db.transaction(async (tx) => {
        for (const { requirementIds, ...d } of drafts) {
          const [row] = await tx.insert(findings).values({ ...d, orgId: ctx.orgId, projectId }).onConflictDoNothing().returning({ id: findings.id });
          if (!row) continue;
          created++;
          if (requirementIds.length) await tx.insert(findingRequirements).values(requirementIds.map((requirementId) => ({ findingId: row.id, requirementId })));
          await audit(tx, ctx, "finding.created", "finding", row.id, { detectorId: d.detectorId });
        }
      });
      return created;
    },
    async list(projectId: string) {
      await getProject(db, ctx, projectId);
      return db.select().from(findings).where(and(eq(findings.projectId, projectId), eq(findings.orgId, ctx.orgId))).orderBy(desc(findings.createdAt));
    },
  };
}
