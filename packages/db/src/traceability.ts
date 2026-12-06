import { and, asc, desc, eq, inArray, isNull, like, ne, or } from "drizzle-orm";
import { coverageInputs } from "./evidence.ts";
import { type Db, NotFoundError, type OrgContext } from "./internal.ts";
import {
  auditEvents, evidenceFiles, evidenceItems, findingEvidence, findingRequirements, findingReviews, findings, methodologies,
  methodologyRequirements, methodologyVersions, monitoringDatasets, profiles, projectRequirements, projects, requirementEvidenceLinks,
} from "./schema.ts";

async function getProject(db: Db, ctx: OrgContext, projectId: string) {
  const [p] = await db.select().from(projects).where(and(eq(projects.id, projectId), eq(projects.orgId, ctx.orgId)));
  if (!p) throw new NotFoundError("project not found");
  return p;
}

const names = async (db: Db, userIds: (string | null)[]) => {
  const ids = [...new Set(userIds.filter((x): x is string => !!x))];
  const rows = ids.length ? await db.select().from(profiles).where(inArray(profiles.userId, ids)) : [];
  return new Map<string, string>(rows.map((r: any) => [r.userId, r.displayName]));
};

// Everything the project summary shows, as plain numbers and rows. core.buildSummary turns it into the view model.
export async function summaryInputs(db: Db, ctx: OrgContext, projectId: string) {
  const p = await getProject(db, ctx, projectId);
  const coverageRows = await coverageInputs(db, ctx, projectId);
  const open = await db.select({ severity: findings.severity, origin: findings.origin }).from(findings)
    .where(and(eq(findings.projectId, projectId), eq(findings.orgId, ctx.orgId), eq(findings.status, "open")));
  const pendingLinks = await db.select({ id: requirementEvidenceLinks.id }).from(requirementEvidenceLinks)
    .where(and(eq(requirementEvidenceLinks.projectId, projectId), eq(requirementEvidenceLinks.status, "pending_review")));
  const pendingRequirements = p.methodologyVersionId
    ? await db.select({ id: methodologyRequirements.id }).from(methodologyRequirements)
      .where(and(eq(methodologyRequirements.versionId, p.methodologyVersionId), eq(methodologyRequirements.reviewStatus, "pending_review")))
    : [];

  // Recent activity: audit events about this project's own records.
  const [fs, ls, es, ds] = await Promise.all([
    db.select({ id: findings.id }).from(findings).where(eq(findings.projectId, projectId)),
    db.select({ id: requirementEvidenceLinks.id }).from(requirementEvidenceLinks).where(eq(requirementEvidenceLinks.projectId, projectId)),
    db.select({ id: evidenceFiles.id, itemId: evidenceItems.id }).from(evidenceFiles).innerJoin(evidenceItems, eq(evidenceItems.id, evidenceFiles.itemId)).where(eq(evidenceItems.projectId, projectId)),
    db.select({ id: monitoringDatasets.id }).from(monitoringDatasets).where(eq(monitoringDatasets.projectId, projectId)),
  ]);
  const ids = [projectId, ...fs.map((x: any) => x.id), ...ls.map((x: any) => x.id), ...es.flatMap((x: any) => [x.id, x.itemId]), ...ds.map((x: any) => x.id)];
  const recent = await db.select({ action: auditEvents.action, entityType: auditEvents.entityType, createdAt: auditEvents.createdAt, actorId: auditEvents.actorId })
    .from(auditEvents).where(and(eq(auditEvents.orgId, ctx.orgId), or(inArray(auditEvents.entityId, ids), like(auditEvents.entityId, `${projectId}:%`))))
    .orderBy(desc(auditEvents.id)).limit(10);
  const who = await names(db, recent.map((r: any) => r.actorId));
  return {
    project: p, coverageRows,
    openFindings: open as { severity: "high" | "medium" | "low"; origin: string }[],
    pendingLinks: pendingLinks.length, pendingRequirements: pendingRequirements.length,
    recent: recent.map((r: any) => ({ action: r.action as string, entityType: r.entityType as string, at: (r.createdAt as Date).toISOString(), actor: who.get(r.actorId) ?? "Unknown" })),
  };
}

// One row per active project. N+1 queries: fine for a handful of projects. // ponytail: batch if an org has hundreds.
export async function dashboardRows(db: Db, ctx: OrgContext) {
  const ps = await db.select().from(projects).where(and(eq(projects.orgId, ctx.orgId), isNull(projects.archivedAt))).orderBy(desc(projects.createdAt));
  const out = [];
  for (const p of ps) {
    const rows = await coverageInputs(db, ctx, p.id);
    const open = await db.select({ severity: findings.severity }).from(findings)
      .where(and(eq(findings.projectId, p.id), eq(findings.orgId, ctx.orgId), eq(findings.status, "open")));
    out.push({ project: p, coverageRows: rows, openFindings: open as { severity: "high" | "medium" | "low" }[] });
  }
  return out;
}

export type GraphNode = { id: string; type: "project" | "version" | "requirement" | "evidence" | "finding" | "decision"; label: string; meta: Record<string, string | number | boolean | null> };
export type GraphEdge = { from: string; to: string; kind: string };

// Nodes and edges come straight from joins over real rows, so the graph cannot show a relationship that does not exist.
export async function provenanceGraph(db: Db, ctx: OrgContext, projectId: string) {
  const p = await getProject(db, ctx, projectId);
  const nodes = new Map<string, GraphNode>();
  const edges: GraphEdge[] = [];
  const node = (n: GraphNode) => nodes.set(n.id, n);
  node({ id: `project:${p.id}`, type: "project", label: p.name, meta: {} });

  const reqIds = new Set<string>();
  if (p.methodologyVersionId) {
    const [v] = await db.select({ label: methodologyVersions.versionLabel, name: methodologies.name }).from(methodologyVersions)
      .innerJoin(methodologies, eq(methodologies.id, methodologyVersions.methodologyId)).where(eq(methodologyVersions.id, p.methodologyVersionId));
    node({ id: `version:${p.methodologyVersionId}`, type: "version", label: `${v.name} ${v.label}`, meta: {} });
    edges.push({ from: `project:${p.id}`, to: `version:${p.methodologyVersionId}`, kind: "uses" });
    const reqs = await db.select().from(methodologyRequirements)
      .where(and(eq(methodologyRequirements.versionId, p.methodologyVersionId), ne(methodologyRequirements.reviewStatus, "rejected"))).orderBy(asc(methodologyRequirements.sourcePage));
    const decided = await db.select().from(projectRequirements).where(eq(projectRequirements.projectId, projectId));
    const who = await names(db, decided.map((d: any) => d.decidedBy));
    for (const r of reqs) {
      reqIds.add(r.id);
      const d = decided.find((x: any) => x.requirementId === r.id);
      node({ id: `req:${r.id}`, type: "requirement", label: r.code ? `${r.code} ${r.title}` : r.title, meta: { category: r.category, obligation: r.obligation, applicability: d?.applicability ?? null } });
      edges.push({ from: `version:${p.methodologyVersionId}`, to: `req:${r.id}`, kind: "contains" });
      if (d) {
        node({ id: `decision:app:${r.id}`, type: "decision", label: `${d.applicability === "applicable" ? "Applicable" : "Not applicable"}, by ${who.get(d.decidedBy) ?? "Unknown"}`, meta: {} });
        edges.push({ from: `req:${r.id}`, to: `decision:app:${r.id}`, kind: "decided" });
      }
    }
  }

  const evLabel = async (ids: string[]) => {
    const rows = ids.length ? await db.select({ id: evidenceFiles.id, v: evidenceFiles.versionNo, cur: evidenceFiles.isCurrent, title: evidenceItems.title, category: evidenceItems.category })
      .from(evidenceFiles).innerJoin(evidenceItems, eq(evidenceItems.id, evidenceFiles.itemId)).where(inArray(evidenceFiles.id, ids)) : [];
    for (const r of rows) node({ id: `ev:${r.id}`, type: "evidence", label: `${r.title} v${r.v}`, meta: { category: r.category, current: r.cur } });
  };

  const links = await db.select().from(requirementEvidenceLinks).where(eq(requirementEvidenceLinks.projectId, projectId));
  const linkWho = await names(db, links.map((l: any) => l.reviewedBy));
  await evLabel([...new Set(links.map((l: any) => l.evidenceFileId as string))]);
  for (const l of links) if (reqIds.has(l.requirementId))
    edges.push({ from: `req:${l.requirementId}`, to: `ev:${l.evidenceFileId}`, kind: `link:${l.status}:${l.origin}${l.reviewedBy ? `:${linkWho.get(l.reviewedBy) ?? "Unknown"}` : ""}` });

  const fs = await db.select().from(findings).where(and(eq(findings.projectId, projectId), eq(findings.orgId, ctx.orgId)));
  const fids = fs.map((f: any) => f.id as string);
  const [fr, fe, rv] = fids.length ? await Promise.all([
    db.select().from(findingRequirements).where(inArray(findingRequirements.findingId, fids)),
    db.select().from(findingEvidence).where(inArray(findingEvidence.findingId, fids)),
    db.select().from(findingReviews).where(inArray(findingReviews.findingId, fids)).orderBy(asc(findingReviews.createdAt)),
  ]) : [[], [], []];
  await evLabel([...new Set(fe.map((x: any) => x.evidenceFileId as string))].filter((id) => !nodes.has(`ev:${id}`)));
  const revWho = await names(db, rv.map((r: any) => r.reviewerId));
  for (const f of fs) node({ id: `finding:${f.id}`, type: "finding", label: f.title, meta: { severity: f.severity, origin: f.origin, status: f.status } });
  for (const x of fr) if (reqIds.has(x.requirementId)) edges.push({ from: `req:${x.requirementId}`, to: `finding:${x.findingId}`, kind: "raised" });
  for (const x of fe) edges.push({ from: `ev:${x.evidenceFileId}`, to: `finding:${x.findingId}`, kind: "cited" });
  for (const r of rv) {
    node({ id: `decision:${r.id}`, type: "decision", label: `${r.decision}, by ${revWho.get(r.reviewerId) ?? "Unknown"}`, meta: { note: r.note } });
    edges.push({ from: `finding:${r.findingId}`, to: `decision:${r.id}`, kind: "decided" });
  }
  return { nodes: [...nodes.values()], edges };
}

// Plain rows for the report and CSV: requirement -> its links with quotes, page, origin, status and reviewer.
export async function reportInputs(db: Db, ctx: OrgContext, projectId: string) {
  const p = await getProject(db, ctx, projectId);
  const rows = await coverageInputs(db, ctx, projectId);
  const reqs = p.methodologyVersionId
    ? await db.select().from(methodologyRequirements).where(and(eq(methodologyRequirements.versionId, p.methodologyVersionId), ne(methodologyRequirements.reviewStatus, "rejected"))).orderBy(asc(methodologyRequirements.sourcePage))
    : [];
  const links = await db.select({ l: requirementEvidenceLinks, title: evidenceItems.title, versionNo: evidenceFiles.versionNo, current: evidenceFiles.isCurrent })
    .from(requirementEvidenceLinks)
    .innerJoin(evidenceFiles, eq(evidenceFiles.id, requirementEvidenceLinks.evidenceFileId))
    .innerJoin(evidenceItems, eq(evidenceItems.id, evidenceFiles.itemId))
    .where(eq(requirementEvidenceLinks.projectId, projectId)).orderBy(asc(requirementEvidenceLinks.createdAt));
  const who = await names(db, links.map((x: any) => x.l.reviewedBy));
  const fs = await db.select().from(findings).where(and(eq(findings.projectId, projectId), eq(findings.orgId, ctx.orgId))).orderBy(desc(findings.createdAt));
  let methodology: { name: string; versionLabel: string } | null = null;
  if (p.methodologyVersionId) {
    const [v] = await db.select({ versionLabel: methodologyVersions.versionLabel, name: methodologies.name }).from(methodologyVersions)
      .innerJoin(methodologies, eq(methodologies.id, methodologyVersions.methodologyId)).where(eq(methodologyVersions.id, p.methodologyVersionId));
    methodology = v;
  }
  return {
    project: p, methodology,
    requirements: reqs.map((r: any) => ({
      id: r.id as string, code: r.code as string | null, title: r.title as string, category: r.category as string, obligation: r.obligation as string,
      sourcePage: r.sourcePage as number, sourceText: r.sourceText as string, quoteVerified: r.quoteVerified as boolean, reviewStatus: r.reviewStatus as string,
      applicability: (rows.find((c) => c.requirementId === r.id)?.applicability ?? null) as "applicable" | "not_applicable" | null,
      links: links.filter((x: any) => x.l.requirementId === r.id).map((x: any) => ({
        evidenceTitle: x.title as string, versionNo: x.versionNo as number, current: x.current as boolean, sourcePage: x.l.sourcePage as number | null,
        quote: x.l.quote as string, quoteVerified: x.l.quoteVerified as boolean, origin: x.l.origin as string, status: x.l.status as string,
        reviewer: x.l.reviewedBy ? (who.get(x.l.reviewedBy) ?? "Unknown") : null,
      })),
    })),
    coverageRows: rows,
    findings: fs.map((f: any) => ({ title: f.title as string, severity: f.severity as string, origin: f.origin as string, status: f.status as string, explanation: f.explanation as string })),
  };
}
