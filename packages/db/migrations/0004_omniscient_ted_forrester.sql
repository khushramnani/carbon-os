CREATE TYPE "app"."applicability" AS ENUM('applicable', 'not_applicable');--> statement-breakpoint
CREATE TYPE "app"."evidence_status" AS ENUM('pending', 'processing', 'ready', 'needs_ocr', 'failed');--> statement-breakpoint
CREATE TYPE "app"."finding_origin" AS ENUM('rule', 'statistic', 'ai', 'person');--> statement-breakpoint
CREATE TYPE "app"."finding_status" AS ENUM('open', 'resolved', 'dismissed');--> statement-breakpoint
CREATE TYPE "app"."link_origin" AS ENUM('ai', 'person');--> statement-breakpoint
CREATE TYPE "app"."severity" AS ENUM('high', 'medium', 'low');--> statement-breakpoint
CREATE TABLE "app"."evidence_files" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"item_id" uuid NOT NULL,
	"file_id" uuid NOT NULL,
	"version_no" integer NOT NULL,
	"supersedes_id" uuid,
	"is_current" boolean DEFAULT true NOT NULL,
	"period_start" date,
	"period_end" date,
	"processing_status" "app"."evidence_status" DEFAULT 'pending' NOT NULL,
	"created_by" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "evidence_version_no" UNIQUE("item_id","version_no")
);
--> statement-breakpoint
CREATE TABLE "app"."evidence_items" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"org_id" uuid NOT NULL,
	"project_id" uuid NOT NULL,
	"category" text NOT NULL,
	"title" text NOT NULL,
	"created_by" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"archived_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "app"."finding_evidence" (
	"finding_id" uuid NOT NULL,
	"evidence_file_id" uuid NOT NULL,
	CONSTRAINT "finding_evidence_finding_id_evidence_file_id_pk" PRIMARY KEY("finding_id","evidence_file_id")
);
--> statement-breakpoint
CREATE TABLE "app"."finding_requirements" (
	"finding_id" uuid NOT NULL,
	"requirement_id" uuid NOT NULL,
	CONSTRAINT "finding_requirements_finding_id_requirement_id_pk" PRIMARY KEY("finding_id","requirement_id")
);
--> statement-breakpoint
CREATE TABLE "app"."findings" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"org_id" uuid NOT NULL,
	"project_id" uuid NOT NULL,
	"detector_id" text NOT NULL,
	"detector_version" text NOT NULL,
	"origin" "app"."finding_origin" NOT NULL,
	"severity" "app"."severity" NOT NULL,
	"title" text NOT NULL,
	"explanation" text NOT NULL,
	"status" "app"."finding_status" DEFAULT 'open' NOT NULL,
	"dedupe_key" text NOT NULL,
	"ai_run_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "finding_dedupe" UNIQUE("project_id","dedupe_key")
);
--> statement-breakpoint
CREATE TABLE "app"."project_requirements" (
	"project_id" uuid NOT NULL,
	"requirement_id" uuid NOT NULL,
	"applicability" "app"."applicability" NOT NULL,
	"rationale" text,
	"decided_by" uuid NOT NULL,
	"decided_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "project_requirements_project_id_requirement_id_pk" PRIMARY KEY("project_id","requirement_id")
);
--> statement-breakpoint
CREATE TABLE "app"."requirement_evidence_links" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"project_id" uuid NOT NULL,
	"requirement_id" uuid NOT NULL,
	"evidence_file_id" uuid NOT NULL,
	"chunk_id" uuid,
	"source_page" integer,
	"quote" text NOT NULL,
	"quote_verified" boolean DEFAULT false NOT NULL,
	"rationale" text,
	"origin" "app"."link_origin" NOT NULL,
	"status" "app"."review_status" DEFAULT 'pending_review' NOT NULL,
	"reviewed_by" uuid,
	"reviewed_at" timestamp with time zone,
	"dedupe_key" text NOT NULL,
	"ai_run_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "link_dedupe" UNIQUE("project_id","requirement_id","evidence_file_id","dedupe_key")
);
--> statement-breakpoint
ALTER TABLE "app"."projects" ADD COLUMN "methodology_version_id" uuid;--> statement-breakpoint
ALTER TABLE "app"."evidence_files" ADD CONSTRAINT "evidence_files_item_id_evidence_items_id_fk" FOREIGN KEY ("item_id") REFERENCES "app"."evidence_items"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."evidence_files" ADD CONSTRAINT "evidence_files_file_id_files_id_fk" FOREIGN KEY ("file_id") REFERENCES "app"."files"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."evidence_items" ADD CONSTRAINT "evidence_items_org_id_organizations_id_fk" FOREIGN KEY ("org_id") REFERENCES "app"."organizations"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."evidence_items" ADD CONSTRAINT "evidence_items_project_id_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "app"."projects"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."finding_evidence" ADD CONSTRAINT "finding_evidence_finding_id_findings_id_fk" FOREIGN KEY ("finding_id") REFERENCES "app"."findings"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."finding_evidence" ADD CONSTRAINT "finding_evidence_evidence_file_id_evidence_files_id_fk" FOREIGN KEY ("evidence_file_id") REFERENCES "app"."evidence_files"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."finding_requirements" ADD CONSTRAINT "finding_requirements_finding_id_findings_id_fk" FOREIGN KEY ("finding_id") REFERENCES "app"."findings"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."finding_requirements" ADD CONSTRAINT "finding_requirements_requirement_id_methodology_requirements_id_fk" FOREIGN KEY ("requirement_id") REFERENCES "app"."methodology_requirements"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."findings" ADD CONSTRAINT "findings_org_id_organizations_id_fk" FOREIGN KEY ("org_id") REFERENCES "app"."organizations"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."findings" ADD CONSTRAINT "findings_project_id_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "app"."projects"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."findings" ADD CONSTRAINT "findings_ai_run_id_ai_runs_id_fk" FOREIGN KEY ("ai_run_id") REFERENCES "app"."ai_runs"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."project_requirements" ADD CONSTRAINT "project_requirements_project_id_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "app"."projects"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."project_requirements" ADD CONSTRAINT "project_requirements_requirement_id_methodology_requirements_id_fk" FOREIGN KEY ("requirement_id") REFERENCES "app"."methodology_requirements"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."requirement_evidence_links" ADD CONSTRAINT "requirement_evidence_links_project_id_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "app"."projects"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."requirement_evidence_links" ADD CONSTRAINT "requirement_evidence_links_requirement_id_methodology_requirements_id_fk" FOREIGN KEY ("requirement_id") REFERENCES "app"."methodology_requirements"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."requirement_evidence_links" ADD CONSTRAINT "requirement_evidence_links_evidence_file_id_evidence_files_id_fk" FOREIGN KEY ("evidence_file_id") REFERENCES "app"."evidence_files"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."requirement_evidence_links" ADD CONSTRAINT "requirement_evidence_links_chunk_id_document_chunks_id_fk" FOREIGN KEY ("chunk_id") REFERENCES "app"."document_chunks"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."requirement_evidence_links" ADD CONSTRAINT "requirement_evidence_links_ai_run_id_ai_runs_id_fk" FOREIGN KEY ("ai_run_id") REFERENCES "app"."ai_runs"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "evidence_one_current" ON "app"."evidence_files" USING btree ("item_id") WHERE "app"."evidence_files"."is_current";--> statement-breakpoint
CREATE INDEX "evidence_items_project_idx" ON "app"."evidence_items" USING btree ("project_id");--> statement-breakpoint
CREATE INDEX "findings_project_idx" ON "app"."findings" USING btree ("project_id");