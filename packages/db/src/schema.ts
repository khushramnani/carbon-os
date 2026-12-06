import { bigserial, bigint, boolean, date, index, integer, jsonb, pgSchema, primaryKey, text, timestamp, unique, uuid } from "drizzle-orm/pg-core";

// Everything lives in `app`, which Supabase's Data API does not expose.
export const app = pgSchema("app");
export const roleEnum = app.enum("role", ["owner", "member", "reviewer"]);
const created = () => timestamp("created_at", { withTimezone: true }).notNull().defaultNow();

export const organizations = app.table("organizations", {
  id: uuid("id").primaryKey().defaultRandom(),
  name: text("name").notNull(),
  createdAt: created(),
});

export const profiles = app.table("profiles", {
  userId: uuid("user_id").primaryKey(),
  displayName: text("display_name").notNull(),
  createdAt: created(),
});

export const organizationMembers = app.table("organization_members", {
  orgId: uuid("org_id").notNull().references(() => organizations.id),
  userId: uuid("user_id").notNull(),
  role: roleEnum("role").notNull(),
  createdAt: created(),
}, (t) => [primaryKey({ columns: [t.orgId, t.userId] }), index("members_user_idx").on(t.userId)]);

export const files = app.table("files", {
  id: uuid("id").primaryKey().defaultRandom(),
  orgId: uuid("org_id").notNull().references(() => organizations.id),
  storageKey: text("storage_key").notNull(),
  sha256: text("sha256").notNull(),
  mimeType: text("mime_type").notNull(),
  sizeBytes: bigint("size_bytes", { mode: "number" }).notNull(),
  uploaderId: uuid("uploader_id").notNull(),
  createdAt: created(),
}, (t) => [index("files_org_idx").on(t.orgId)]);

export const projects = app.table("projects", {
  id: uuid("id").primaryKey().defaultRandom(),
  orgId: uuid("org_id").notNull().references(() => organizations.id),
  name: text("name").notNull(),
  developerOrganization: text("developer_organization"),
  startDate: date("start_date"),
  creditingPeriodStart: date("crediting_period_start"),
  creditingPeriodEnd: date("crediting_period_end"),
  createdBy: uuid("created_by").notNull(),
  createdAt: created(),
  archivedAt: timestamp("archived_at", { withTimezone: true }),
}, (t) => [index("projects_org_idx").on(t.orgId)]);

export const auditEvents = app.table("audit_events", {
  id: bigserial("id", { mode: "number" }).primaryKey(),
  orgId: uuid("org_id").notNull().references(() => organizations.id),
  actorId: uuid("actor_id").notNull(),
  action: text("action").notNull(),
  entityType: text("entity_type").notNull(),
  entityId: text("entity_id").notNull(),
  metadata: jsonb("metadata"),
  createdAt: created(),
}, (t) => [index("audit_org_idx").on(t.orgId, t.createdAt)]);

// ---- Phase 2: methodology engine ----
export const visibilityEnum = app.enum("visibility", ["public", "private"]);
export const versionStatusEnum = app.enum("version_status", ["processing", "needs_ocr", "awaiting_review", "reviewed", "failed"]);
export const obligationEnum = app.enum("obligation", ["mandatory", "conditional", "optional"]);
export const reviewStatusEnum = app.enum("review_status", ["pending_review", "accepted", "rejected"]);
export const jobStatusEnum = app.enum("job_status", ["queued", "running", "succeeded", "failed", "cancelled"]);

export const methodologies = app.table("methodologies", {
  id: uuid("id").primaryKey().defaultRandom(),
  orgId: uuid("org_id").references(() => organizations.id), // null = public library
  visibility: visibilityEnum("visibility").notNull().default("private"),
  name: text("name").notNull(),
  publisher: text("publisher"),
  createdAt: created(),
}, (t) => [index("methodologies_org_idx").on(t.orgId)]);

export const methodologyVersions = app.table("methodology_versions", {
  id: uuid("id").primaryKey().defaultRandom(),
  methodologyId: uuid("methodology_id").notNull().references(() => methodologies.id),
  versionLabel: text("version_label").notNull(),
  sourceFileId: uuid("source_file_id").references(() => files.id),
  status: versionStatusEnum("status").notNull().default("processing"),
  createdBy: uuid("created_by").notNull(),
  createdAt: created(),
}, (t) => [unique("methodology_version_label").on(t.methodologyId, t.versionLabel)]);

export const documentPages = app.table("document_pages", {
  fileId: uuid("file_id").notNull().references(() => files.id),
  pageNo: integer("page_no").notNull(),
  text: text("text").notNull(),
}, (t) => [primaryKey({ columns: [t.fileId, t.pageNo] })]);

export const documentChunks = app.table("document_chunks", {
  id: uuid("id").primaryKey().defaultRandom(),
  fileId: uuid("file_id").notNull().references(() => files.id),
  chunkIndex: integer("chunk_index").notNull(),
  firstPage: integer("first_page").notNull(),
  lastPage: integer("last_page").notNull(),
  text: text("text").notNull(),
}, (t) => [unique("document_chunk_idx").on(t.fileId, t.chunkIndex)]);

export const processingJobs = app.table("processing_jobs", {
  id: uuid("id").primaryKey().defaultRandom(),
  orgId: uuid("org_id").notNull().references(() => organizations.id),
  type: text("type").notNull(),
  subjectType: text("subject_type").notNull(),
  subjectId: uuid("subject_id").notNull(),
  status: jobStatusEnum("status").notNull().default("queued"),
  heartbeatAt: timestamp("heartbeat_at", { withTimezone: true }),
  error: text("error"),
  createdBy: uuid("created_by").notNull(),
  createdAt: created(),
  finishedAt: timestamp("finished_at", { withTimezone: true }),
}, (t) => [index("jobs_org_idx").on(t.orgId, t.createdAt)]);

export const jobTasks = app.table("job_tasks", {
  id: uuid("id").primaryKey().defaultRandom(),
  jobId: uuid("job_id").notNull().references(() => processingJobs.id),
  taskKey: text("task_key").notNull(), // e.g. "parse", "extract:3"; unique per job so retries cannot duplicate
  status: jobStatusEnum("status").notNull().default("queued"),
  attempts: integer("attempts").notNull().default(0),
  error: text("error"),
  createdAt: created(),
}, (t) => [unique("job_task_key").on(t.jobId, t.taskKey)]);

export const aiRuns = app.table("ai_runs", {
  id: uuid("id").primaryKey().defaultRandom(),
  orgId: uuid("org_id").notNull().references(() => organizations.id),
  jobTaskId: uuid("job_task_id").references(() => jobTasks.id),
  modelId: text("model_id").notNull(),
  promptVersion: text("prompt_version").notNull(),
  inputTokens: integer("input_tokens"),
  outputTokens: integer("output_tokens"),
  status: text("status").notNull(),
  createdAt: created(),
});

export const aiBudgets = app.table("ai_budgets", {
  orgId: uuid("org_id").notNull().references(() => organizations.id),
  day: date("day").notNull(),
  tokensUsed: bigint("tokens_used", { mode: "number" }).notNull().default(0),
  tokenLimit: bigint("token_limit", { mode: "number" }).notNull(),
}, (t) => [primaryKey({ columns: [t.orgId, t.day] })]);

export const methodologyRequirements = app.table("methodology_requirements", {
  id: uuid("id").primaryKey().defaultRandom(),
  versionId: uuid("version_id").notNull().references(() => methodologyVersions.id),
  code: text("code"),
  title: text("title").notNull(),
  category: text("category").notNull(),
  obligation: obligationEnum("obligation").notNull(),
  condition: text("condition"),
  expectedEvidence: text("expected_evidence"),
  monitoringFrequency: text("monitoring_frequency"),
  rule: text("rule"),
  sourcePage: integer("source_page").notNull(),
  sourceText: text("source_text").notNull(),
  sourceCharStart: integer("source_char_start"),
  sourceCharEnd: integer("source_char_end"),
  quoteVerified: boolean("quote_verified").notNull().default(false),
  reviewStatus: reviewStatusEnum("review_status").notNull().default("pending_review"),
  reviewedBy: uuid("reviewed_by"),
  reviewedAt: timestamp("reviewed_at", { withTimezone: true }),
  dedupeKey: text("dedupe_key").notNull(),
  aiRunId: uuid("ai_run_id").references(() => aiRuns.id),
  lineageKey: text("lineage_key"),
  previousRequirementId: uuid("previous_requirement_id"),
  createdAt: created(),
}, (t) => [unique("requirement_dedupe").on(t.versionId, t.dedupeKey)]);