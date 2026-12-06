import { and, asc, desc, eq, inArray, isNull, ne, sql } from "drizzle-orm";
import { audit, type Db, InvalidTransitionError, NotFoundError, type OrgContext, requireMember, requireWrite, ValidationError } from "./internal.ts";
import {
  evidenceFiles, evidenceItems, files, findingEvidence, findingObservations, findingRequirements, findingReviews, findings,
  methodologyRequirements, monitoringDatasets, monitoringObservations, projectRequirements, projects, requirementEvidenceLinks,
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
      requireMember(ctx);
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
  datasetId?: string | null; observationIds?: string[]; evidenceFileIds?: string[];
};

type Sources = { requirementIds?: string[]; datasetId?: string | null; observationIds?: string[]; evidenceFileIds?: string[] };

// Every source a finding cites must belong to this project and org.
async function assertSources(db: Db, ctx: OrgContext, p: { id: string; methodologyVersionId: string | null }, s: Sources) {
  const reqs = s.requirementIds ?? [];
  if (reqs.length) {
    const allowed = await requirementIdsFor(db, p.methodologyVersionId);
    if (reqs.some((id) => !allowed.has(id))) throw new NotFoundError("requirement not found");
  }
  if (s.datasetId) {
    const [d] = await db.select({ id: monitoringDatasets.id }).from(monitoringDatasets)
      .where(and(eq(monitoringDatasets.id, s.datasetId), eq(monitoringDatasets.projectId, p.id), eq(monitoringDatasets.orgId, ctx.orgId)));
    if (!d) throw new NotFoundError("dataset not found");
  }
  const obs = [...new Set(s.observationIds ?? [])];
  if (obs.length) {
    const rows = await db.select({ id: monitoringObservations.id }).from(monitoringObservations)
      .innerJoin(monitoringDatasets, eq(monitoringDatasets.id, monitoringObservations.datasetId))
      .where(and(inArray(monitoringObservations.id, obs), eq(monitoringDatasets.projectId, p.id), eq(monitoringDatasets.orgId, ctx.orgId)));
    if (rows.length !== obs.length) throw new NotFoundError("observation not found");
  }
  const ev = [...new Set(s.evidenceFileIds ?? [])];
  if (ev.length) {
    const rows = await db.select({ id: evidenceFiles.id }).from(evidenceFiles)
      .innerJoin(evidenceItems, eq(evidenceItems.id, evidenceFiles.itemId))
      .where(and(inArray(evidenceFiles.id, ev), eq(evidenceItems.projectId, p.id), eq(evidenceItems.orgId, ctx.orgId)));
    if (rows.length !== ev.length) throw new NotFoundError("evidence not found");
  }
}

async function insertFinding(tx: Db, ctx: OrgContext, projectId: string, d: FindingDraft) {
  const { requirementIds, observationIds = [], evidenceFileIds = [], ...row } = d;
  const [f] = await tx.insert(findings).values({ ...row, orgId: ctx.orgId, projectId }).onConflictDoNothing().returning({ id: findings.id });
  if (!f) return null;
  if (requirementIds.length) await tx.insert(findingRequirements).values(requirementIds.map((requirementId) => ({ findingId: f.id, requirementId })));
  const obs = [...new Set(observationIds)];
  for (let i = 0; i < obs.length; i += 1000) await tx.insert(findingObservations).values(obs.slice(i, i + 1000).map((observationId) => ({ findingId: f.id, observationId })));
  const ev = [...new Set(evidenceFileIds)];
  if (ev.length) await tx.insert(findingEvidence).values(ev.map((evidenceFileId) => ({ findingId: f.id, evidenceFileId })));
  await audit(tx, ctx, "finding.created", "finding", f.id, { detectorId: d.detectorId });
  return f.id as string;
}

// The one place findings are written. Re-running a detector cannot create the same finding twice.
export function findingsRepo(db: Db, ctx: OrgContext) {
  async function mine(findingId: string) {
    const [f] = await db.select().from(findings).where(and(eq(findings.id, findingId), eq(findings.orgId, ctx.orgId)));
    return f ?? null;
  }
  return {
    async createMany(projectId: string, drafts: FindingDraft[]) {
      requireWrite(ctx);
      const p = await getProject(db, ctx, projectId);
      for (const d of drafts) await assertSources(db, ctx, p, d);
      let created = 0;
      await db.transaction(async (tx) => { for (const d of drafts) if (await insertFinding(tx, ctx, projectId, d)) created++; });
      return created;
    },
    // Any member may raise a finding by hand, a Reviewer included: it is a reviewing act, and origin is recorded as Person.
    async addManual(projectId: string, input: { title: string; explanation: string; severity: "high" | "medium" | "low" } & Sources) {
      requireMember(ctx);
      if (!input.title.trim() || !input.explanation.trim()) throw new ValidationError("title and explanation are required");
      const p = await getProject(db, ctx, projectId);
      await assertSources(db, ctx, p, input);
      return db.transaction(async (tx) => {
        const id = await insertFinding(tx, ctx, projectId, {
          detectorId: "manual", detectorVersion: "1", origin: "person", severity: input.severity, title: input.title, explanation: input.explanation,
          dedupeKey: `manual:${crypto.randomUUID()}`, requirementIds: input.requirementIds ?? [], datasetId: input.datasetId,
          observationIds: input.observationIds, evidenceFileIds: input.evidenceFileIds,
        });
        return id!;
      });
    },
    // open -> resolved | dismissed, and back to open. Dismissing needs a reason. History is append-only.
    async review(findingId: string, decision: "open" | "resolved" | "dismissed", note?: string) {
      requireMember(ctx);
      const f = await mine(findingId);
      if (!f) throw new NotFoundError("finding not found");
      const ok = f.status === "open" ? decision !== "open" : decision === "open";
      if (!ok) throw new InvalidTransitionError(`cannot go from ${f.status} to ${decision}`);
      if (decision === "dismissed" && !note?.trim()) throw new ValidationError("a reason is required to dismiss a finding");
      return db.transaction(async (tx) => {
        await tx.insert(findingReviews).values({ findingId, reviewerId: ctx.userId, decision, note });
        const [row] = await tx.update(findings).set({ status: decision }).where(and(eq(findings.id, findingId), eq(findings.status, f.status))).returning();
        if (!row) throw new InvalidTransitionError("finding changed, reload and retry");
        await audit(tx, ctx, `finding.${decision}`, "finding", findingId, { note });
        return row;
      });
    },
    async get(findingId: string) {
      const f = await mine(findingId);
      if (!f) return null;
      const [requirements, evidence, observations, reviews] = await Promise.all([
        db.select({ id: findingRequirements.requirementId }).from(findingRequirements).where(eq(findingRequirements.findingId, findingId)),
        db.select({ id: findingEvidence.evidenceFileId }).from(findingEvidence).where(eq(findingEvidence.findingId, findingId)),
        db.select({ id: monitoringObservations.id, rowNumber: monitoringObservations.rowNumber, period: monitoringObservations.period, value: monitoringObservations.value })
          .from(findingObservations).innerJoin(monitoringObservations, eq(monitoringObservations.id, findingObservations.observationId))
          .where(eq(findingObservations.findingId, findingId)).orderBy(asc(monitoringObservations.rowNumber)),
        db.select().from(findingReviews).where(eq(findingReviews.findingId, findingId)).orderBy(asc(findingReviews.createdAt), asc(findingReviews.id)),
      ]);
      return { ...f, requirementIds: requirements.map((r: any) => r.id), evidenceFileIds: evidence.map((e: any) => e.id), observations, reviews };
    },
    async list(projectId: string, opts: { status?: "open" | "resolved" | "dismissed" } = {}) {
      await getProject(db, ctx, projectId);
      const where = and(eq(findings.projectId, projectId), eq(findings.orgId, ctx.orgId), opts.status ? eq(findings.status, opts.status) : undefined);
      return db.select().from(findings).where(where).orderBy(desc(findings.createdAt));
    },
  };
}

export type DatasetInput = {
  fileId: string; name: string; unit?: string | null; frequency?: "daily" | "monthly" | "quarterly" | "annual" | null;
  thresholdMin?: number | null; thresholdMax?: number | null; columnMapping: { period: string; value: string };
  observations: { rowNumber: number; period: string | null; value: number | null; raw: Record<string, string> }[];
};

export function monitoringRepo(db: Db, ctx: OrgContext) {
  async function dataset(id: string) {
    const [d] = await db.select().from(monitoringDatasets).where(and(eq(monitoringDatasets.id, id), eq(monitoringDatasets.orgId, ctx.orgId)));
    if (!d) throw new NotFoundError("dataset not found");
    return d;
  }
  return {
    async importDataset(projectId: string, input: DatasetInput) {
      requireWrite(ctx);
      await getProject(db, ctx, projectId);
      const [file] = await db.select({ id: files.id }).from(files).where(and(eq(files.id, input.fileId), eq(files.orgId, ctx.orgId)));
      if (!file) throw new NotFoundError("file not found");
      const { observations, ...meta } = input;
      return db.transaction(async (tx) => {
        const [d] = await tx.insert(monitoringDatasets).values({ ...meta, orgId: ctx.orgId, projectId, rowCount: observations.length, createdBy: ctx.userId }).returning();
        for (let i = 0; i < observations.length; i += 1000)
          await tx.insert(monitoringObservations).values(observations.slice(i, i + 1000).map((o) => ({ ...o, datasetId: d.id })));
        await audit(tx, ctx, "dataset.imported", "dataset", d.id, { rows: observations.length });
        return d;
      });
    },
    async list(projectId: string) {
      await getProject(db, ctx, projectId);
      return db.select().from(monitoringDatasets).where(and(eq(monitoringDatasets.projectId, projectId), eq(monitoringDatasets.orgId, ctx.orgId))).orderBy(desc(monitoringDatasets.createdAt));
    },
    get: dataset,
    async observations(datasetId: string, opts: { limit?: number; offset?: number } = {}) {
      await dataset(datasetId);
      const q = db.select().from(monitoringObservations).where(eq(monitoringObservations.datasetId, datasetId)).orderBy(asc(monitoringObservations.rowNumber));
      return opts.limit ? q.limit(opts.limit).offset(opts.offset ?? 0) : q;
    },
  };
}