import { eq } from "drizzle-orm";
import {
  applicabilityRepo, coverageInputs, demoContext, type Db, evidenceRepo, findingsRepo, linksRepo, monitoringRepo, projectsRepo, resolveContext, signUp,
} from "@carbonos/db";
import { documentChunks, documentPages, files, methodologies, methodologyRequirements, methodologyVersions, organizations } from "@carbonos/db/schema";
import { missingEvidence } from "@carbonos/core/evidence";
import { chunkPages, findQuote, mergeRequirements, verifyRequirements, type ExtractedRequirement, type Page } from "@carbonos/core/methodology";
import { dateMismatches, detectMonitoring, extractDateFacts, parseCsv, toObservations } from "@carbonos/core/monitoring";
import { EVIDENCE, METHODOLOGY, METHODOLOGY_PAGES, MONITORING_CSV, REQUIREMENTS } from "./data.ts";

export const DEMO_OWNER = "00000000-0000-4000-8000-000000000001";

const sha256 = async (s: string) => [...new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s)))].map((b) => b.toString(16).padStart(2, "0")).join("");

// Seeds the synthetic GreenWells organization through the real repositories, then flips it to read-only.
// Safe to run twice: if a demo organization exists it does nothing.
export async function seedDemo(db: Db) {
  const existing = await demoContext(db);
  if (existing) return { orgId: existing.orgId, created: false as const };

  const org = await signUp(db, { userId: DEMO_OWNER, displayName: "Demo Reviewer", orgName: "GreenWells Demo" });
  const ctx = (await resolveContext(db, DEMO_OWNER, org.id))!;

  // Files are rows only: the demo has no real PDFs in storage, so "open at page" is unavailable for demo documents.
  const storeDocument = async (name: string, mime: string, pages: Page[]) => {
    const text = pages.map((p) => p.text).join("\n");
    const [f] = await db.insert(files).values({ orgId: org.id, storageKey: `demo/${name}`, sha256: await sha256(text), mimeType: mime, sizeBytes: text.length, uploaderId: DEMO_OWNER }).returning();
    if (pages.length) await db.insert(documentPages).values(pages.map((p) => ({ fileId: f.id, pageNo: p.page, text: p.text })));
    const chunks = chunkPages(pages);
    if (chunks.length) await db.insert(documentChunks).values(chunks.map((c) => ({ fileId: f.id, chunkIndex: c.index, firstPage: c.firstPage, lastPage: c.lastPage, text: c.text })));
    return f;
  };

  // Methodology: requirements go through the same verify + merge code the real pipeline uses.
  const mFile = await storeDocument("methodology.pdf", "application/pdf", METHODOLOGY_PAGES);
  const [m] = await db.insert(methodologies).values({ name: METHODOLOGY.name, publisher: METHODOLOGY.publisher, visibility: "public", orgId: null }).returning();
  const [ver] = await db.insert(methodologyVersions).values({ methodologyId: m.id, versionLabel: METHODOLOGY.versionLabel, sourceFileId: mFile.id, status: "reviewed", createdBy: DEMO_OWNER }).returning();
  const verified = verifyRequirements(REQUIREMENTS as ExtractedRequirement[], METHODOLOGY_PAGES);
  const bad = verified.filter((r) => !r.quoteVerified).map((r) => r.code);
  if (bad.length) throw new Error(`seed data: quote not found for requirements ${bad.join(", ")}`);
  const merged = await mergeRequirements(ver.id, verified);
  const reqs = await db.insert(methodologyRequirements).values(merged.map((r) => ({
    versionId: ver.id, code: r.code, title: r.title, category: r.category, obligation: r.obligation, condition: r.condition, expectedEvidence: r.expectedEvidence,
    monitoringFrequency: r.monitoringFrequency, rule: r.rule, sourcePage: r.sourcePage, sourceText: r.sourceText, sourceCharStart: r.sourceCharStart, sourceCharEnd: r.sourceCharEnd,
    quoteVerified: r.quoteVerified, reviewStatus: "accepted" as const, reviewedBy: DEMO_OWNER, reviewedAt: new Date(), dedupeKey: r.dedupeKey,
  }))).returning();
  const req = (code: string) => reqs.find((r: any) => r.code === code)!;

  const project = await projectsRepo(db, ctx).create({
    name: "GreenWells", developerOrganization: "GreenWells Demo Ltd", startDate: "2025-01-01",
    creditingPeriodStart: "2025-01-01", creditingPeriodEnd: "2034-12-31", methodologyVersionId: ver.id,
  });

  // Applicability: 3.3 does not apply, 2.2 is left undecided on purpose so the summary shows it.
  const app = applicabilityRepo(db, ctx);
  for (const r of reqs) {
    if (r.code === "2.2") continue;
    if (r.code === "3.3") await app.decide(project.id, r.id, "not_applicable", "No well within 100 m of a water body (sample decision).");
    else await app.decide(project.id, r.id, "applicable");
  }

  // Evidence, with one replaced version (the plugging certificate was reissued).
  const ev = evidenceRepo(db, ctx);
  const addDoc = async (itemId: string, key: keyof typeof EVIDENCE) => {
    const d = EVIDENCE[key];
    const f = await storeDocument(`${key}.pdf`, "application/pdf", d.pages);
    return ev.addVersion(itemId, { fileId: f.id });
  };
  const item = (key: keyof typeof EVIDENCE) => ev.createItem(project.id, { category: EVIDENCE[key].category, title: EVIDENCE[key].title });
  const lease = await addDoc((await item("lease")).id, "lease");
  const certItem = await item("certV1");
  await addDoc(certItem.id, "certV1");
  const cert = await addDoc(certItem.id, "certV2");
  const plan = await addDoc((await item("plan")).id, "plan");
  const report = await addDoc((await item("report")).id, "report");

  // Links: every quote is checked against the evidence page before it is stored. Some accepted, some rejected, some left pending.
  const links = linksRepo(db, ctx);
  const plan_: [string, string, typeof lease, keyof typeof EVIDENCE, string, "accepted" | "rejected" | "pending"][] = [
    ["2.1", "lease", lease, "lease", "The proponent holds a lease over the remediation site", "accepted"],
    ["3.2", "cert", cert, "certV2", "The regulator certifies that well GW-01 was plugged on 12 March 2025", "accepted"],
    ["3.1", "cert", cert, "certV2", "plugged on 12 March 2025 in accordance with the plugging standard", "rejected"],
    ["4.1", "plan", plan, "plan", "Methane flux will be measured monthly at each plugged well", "accepted"],
    ["4.2", "plan", plan, "plan", "Records are retained for ten years after the end of the crediting period", "pending"],
    ["5.2", "report", report, "report", "Plugging of well GW-01 was completed on 21 March 2025", "pending"],
  ];
  for (const [code, , evFile, key, quote, decision] of plan_) {
    const page = EVIDENCE[key].pages.find((p) => findQuote(p.text, quote));
    if (!page) throw new Error(`seed data: quote not found on evidence page: ${quote}`);
    await links.suggest(project.id, [{ requirementId: req(code).id, evidenceFileId: evFile.id, quote, quoteVerified: true, sourcePage: page.page, rationale: "appears to support this requirement" }]);
    if (decision !== "pending") {
      const l = (await links.list(project.id)).find((x) => x.quote === quote)!;
      await links.review(l.id, decision === "accepted" ? "accepted" : "rejected");
    }
  }

  // Monitoring data with deliberate problems: a gap, a duplicate, a blank and one value over the limit.
  const mapping = { period: "month", value: "methane_kg" };
  const csvFile = await storeDocument("methane.csv", "text/csv", []);
  const dataset = await monitoringRepo(db, ctx).importDataset(project.id, {
    fileId: csvFile.id, name: "Methane flux", unit: "kg", frequency: "monthly", thresholdMax: 10, columnMapping: mapping,
    observations: toObservations(parseCsv(MONITORING_CSV), mapping).observations,
  });
  const obs = await monitoringRepo(db, ctx).observations(dataset.id);
  const f = findingsRepo(db, ctx);
  await f.createMany(project.id, detectMonitoring({ id: dataset.id, name: dataset.name, frequency: dataset.frequency, thresholdMin: dataset.thresholdMin, thresholdMax: dataset.thresholdMax }, obs));

  // Cross-document date mismatch: certificate says 12 March, monitoring report says 21 March.
  const scripted = (fact: object) => ({ extract: async ({ schema }: any) => schema.parse({ facts: [fact] }) });
  const facts = [
    ...(await extractDateFacts({ evidenceFileId: cert.id, pages: EVIDENCE.certV2.pages, extractor: scripted({ field: "well_plugging_date", date: "2025-03-12", sourcePage: 1, quote: "was plugged on 12 March 2025" }) })),
    ...(await extractDateFacts({ evidenceFileId: report.id, pages: EVIDENCE.report.pages, extractor: scripted({ field: "well_plugging_date", date: "2025-03-21", sourcePage: 1, quote: "was completed on 21 March 2025" }) })),
  ];
  await f.createMany(project.id, dateMismatches(project.id, facts).map((d) => ({ ...d, requirementIds: [req("5.2").id] })));

  // Missing-evidence rule over the final state.
  await f.createMany(project.id, missingEvidence(project.id, await coverageInputs(db, ctx, project.id)));

  // One finding is reviewed by a person, so the demo shows history.
  const gap = (await f.list(project.id)).find((x) => x.detectorId === "missing_values")!;
  await f.review(gap.id, "dismissed", "Meter was offline that month (sample reason).");

  await db.update(organizations).set({ isDemo: true }).where(eq(organizations.id, org.id));
  return { orgId: org.id, projectId: project.id, created: true as const };
}
