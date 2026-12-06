CREATE TYPE "app"."job_status" AS ENUM('queued', 'running', 'succeeded', 'failed', 'cancelled');--> statement-breakpoint
CREATE TYPE "app"."obligation" AS ENUM('mandatory', 'conditional', 'optional');--> statement-breakpoint
CREATE TYPE "app"."review_status" AS ENUM('pending_review', 'accepted', 'rejected');--> statement-breakpoint
CREATE TYPE "app"."version_status" AS ENUM('processing', 'needs_ocr', 'awaiting_review', 'reviewed', 'failed');--> statement-breakpoint
CREATE TYPE "app"."visibility" AS ENUM('public', 'private');--> statement-breakpoint
CREATE TABLE "app"."ai_budgets" (
	"org_id" uuid NOT NULL,
	"day" date NOT NULL,
	"tokens_used" bigint DEFAULT 0 NOT NULL,
	"token_limit" bigint NOT NULL,
	CONSTRAINT "ai_budgets_org_id_day_pk" PRIMARY KEY("org_id","day")
);
--> statement-breakpoint
CREATE TABLE "app"."ai_runs" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"org_id" uuid NOT NULL,
	"job_task_id" uuid,
	"model_id" text NOT NULL,
	"prompt_version" text NOT NULL,
	"input_tokens" integer,
	"output_tokens" integer,
	"status" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "app"."document_chunks" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"file_id" uuid NOT NULL,
	"chunk_index" integer NOT NULL,
	"first_page" integer NOT NULL,
	"last_page" integer NOT NULL,
	"text" text NOT NULL,
	CONSTRAINT "document_chunk_idx" UNIQUE("file_id","chunk_index")
);
--> statement-breakpoint
CREATE TABLE "app"."document_pages" (
	"file_id" uuid NOT NULL,
	"page_no" integer NOT NULL,
	"text" text NOT NULL,
	CONSTRAINT "document_pages_file_id_page_no_pk" PRIMARY KEY("file_id","page_no")
);
--> statement-breakpoint
CREATE TABLE "app"."job_tasks" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"job_id" uuid NOT NULL,
	"task_key" text NOT NULL,
	"status" "app"."job_status" DEFAULT 'queued' NOT NULL,
	"attempts" integer DEFAULT 0 NOT NULL,
	"error" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "job_task_key" UNIQUE("job_id","task_key")
);
--> statement-breakpoint
CREATE TABLE "app"."methodologies" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"org_id" uuid,
	"visibility" "app"."visibility" DEFAULT 'private' NOT NULL,
	"name" text NOT NULL,
	"publisher" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "app"."methodology_requirements" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"version_id" uuid NOT NULL,
	"code" text,
	"title" text NOT NULL,
	"category" text NOT NULL,
	"obligation" "app"."obligation" NOT NULL,
	"condition" text,
	"expected_evidence" text,
	"monitoring_frequency" text,
	"rule" text,
	"source_page" integer NOT NULL,
	"source_text" text NOT NULL,
	"source_char_start" integer,
	"source_char_end" integer,
	"quote_verified" boolean DEFAULT false NOT NULL,
	"review_status" "app"."review_status" DEFAULT 'pending_review' NOT NULL,
	"reviewed_by" uuid,
	"reviewed_at" timestamp with time zone,
	"dedupe_key" text NOT NULL,
	"ai_run_id" uuid,
	"lineage_key" text,
	"previous_requirement_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "requirement_dedupe" UNIQUE("version_id","dedupe_key")
);
--> statement-breakpoint
CREATE TABLE "app"."methodology_versions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"methodology_id" uuid NOT NULL,
	"version_label" text NOT NULL,
	"source_file_id" uuid,
	"status" "app"."version_status" DEFAULT 'processing' NOT NULL,
	"created_by" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "methodology_version_label" UNIQUE("methodology_id","version_label")
);
--> statement-breakpoint
CREATE TABLE "app"."processing_jobs" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"org_id" uuid NOT NULL,
	"type" text NOT NULL,
	"subject_type" text NOT NULL,
	"subject_id" uuid NOT NULL,
	"status" "app"."job_status" DEFAULT 'queued' NOT NULL,
	"heartbeat_at" timestamp with time zone,
	"error" text,
	"created_by" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"finished_at" timestamp with time zone
);
--> statement-breakpoint
ALTER TABLE "app"."ai_budgets" ADD CONSTRAINT "ai_budgets_org_id_organizations_id_fk" FOREIGN KEY ("org_id") REFERENCES "app"."organizations"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."ai_runs" ADD CONSTRAINT "ai_runs_org_id_organizations_id_fk" FOREIGN KEY ("org_id") REFERENCES "app"."organizations"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."ai_runs" ADD CONSTRAINT "ai_runs_job_task_id_job_tasks_id_fk" FOREIGN KEY ("job_task_id") REFERENCES "app"."job_tasks"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."document_chunks" ADD CONSTRAINT "document_chunks_file_id_files_id_fk" FOREIGN KEY ("file_id") REFERENCES "app"."files"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."document_pages" ADD CONSTRAINT "document_pages_file_id_files_id_fk" FOREIGN KEY ("file_id") REFERENCES "app"."files"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."job_tasks" ADD CONSTRAINT "job_tasks_job_id_processing_jobs_id_fk" FOREIGN KEY ("job_id") REFERENCES "app"."processing_jobs"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."methodologies" ADD CONSTRAINT "methodologies_org_id_organizations_id_fk" FOREIGN KEY ("org_id") REFERENCES "app"."organizations"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."methodology_requirements" ADD CONSTRAINT "methodology_requirements_version_id_methodology_versions_id_fk" FOREIGN KEY ("version_id") REFERENCES "app"."methodology_versions"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."methodology_requirements" ADD CONSTRAINT "methodology_requirements_ai_run_id_ai_runs_id_fk" FOREIGN KEY ("ai_run_id") REFERENCES "app"."ai_runs"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."methodology_versions" ADD CONSTRAINT "methodology_versions_methodology_id_methodologies_id_fk" FOREIGN KEY ("methodology_id") REFERENCES "app"."methodologies"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."methodology_versions" ADD CONSTRAINT "methodology_versions_source_file_id_files_id_fk" FOREIGN KEY ("source_file_id") REFERENCES "app"."files"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."processing_jobs" ADD CONSTRAINT "processing_jobs_org_id_organizations_id_fk" FOREIGN KEY ("org_id") REFERENCES "app"."organizations"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "methodologies_org_idx" ON "app"."methodologies" USING btree ("org_id");--> statement-breakpoint
CREATE INDEX "jobs_org_idx" ON "app"."processing_jobs" USING btree ("org_id","created_at");