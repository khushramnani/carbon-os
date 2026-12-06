import { bigserial, bigint, date, index, jsonb, pgSchema, primaryKey, text, timestamp, uuid } from "drizzle-orm/pg-core";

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
