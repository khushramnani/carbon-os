CREATE TYPE "app"."frequency" AS ENUM('daily', 'monthly', 'quarterly', 'annual');--> statement-breakpoint
CREATE TABLE "app"."finding_observations" (
	"finding_id" uuid NOT NULL,
	"observation_id" uuid NOT NULL,
	CONSTRAINT "finding_observations_finding_id_observation_id_pk" PRIMARY KEY("finding_id","observation_id")
);
--> statement-breakpoint
CREATE TABLE "app"."finding_reviews" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"finding_id" uuid NOT NULL,
	"reviewer_id" uuid NOT NULL,
	"decision" "app"."finding_status" NOT NULL,
	"note" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "app"."monitoring_datasets" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"org_id" uuid NOT NULL,
	"project_id" uuid NOT NULL,
	"file_id" uuid NOT NULL,
	"name" text NOT NULL,
	"unit" text,
	"frequency" "app"."frequency",
	"threshold_min" double precision,
	"threshold_max" double precision,
	"column_mapping" jsonb NOT NULL,
	"row_count" integer NOT NULL,
	"created_by" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "app"."monitoring_observations" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"dataset_id" uuid NOT NULL,
	"row_number" integer NOT NULL,
	"period" date,
	"value" double precision,
	"raw" jsonb NOT NULL,
	CONSTRAINT "observation_row" UNIQUE("dataset_id","row_number")
);
--> statement-breakpoint
ALTER TABLE "app"."findings" ADD COLUMN "dataset_id" uuid;--> statement-breakpoint
ALTER TABLE "app"."finding_observations" ADD CONSTRAINT "finding_observations_finding_id_findings_id_fk" FOREIGN KEY ("finding_id") REFERENCES "app"."findings"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."finding_observations" ADD CONSTRAINT "finding_observations_observation_id_monitoring_observations_id_fk" FOREIGN KEY ("observation_id") REFERENCES "app"."monitoring_observations"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."finding_reviews" ADD CONSTRAINT "finding_reviews_finding_id_findings_id_fk" FOREIGN KEY ("finding_id") REFERENCES "app"."findings"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."monitoring_datasets" ADD CONSTRAINT "monitoring_datasets_org_id_organizations_id_fk" FOREIGN KEY ("org_id") REFERENCES "app"."organizations"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."monitoring_datasets" ADD CONSTRAINT "monitoring_datasets_project_id_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "app"."projects"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."monitoring_datasets" ADD CONSTRAINT "monitoring_datasets_file_id_files_id_fk" FOREIGN KEY ("file_id") REFERENCES "app"."files"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."monitoring_observations" ADD CONSTRAINT "monitoring_observations_dataset_id_monitoring_datasets_id_fk" FOREIGN KEY ("dataset_id") REFERENCES "app"."monitoring_datasets"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "finding_reviews_idx" ON "app"."finding_reviews" USING btree ("finding_id");--> statement-breakpoint
CREATE INDEX "datasets_project_idx" ON "app"."monitoring_datasets" USING btree ("project_id");--> statement-breakpoint
ALTER TABLE "app"."findings" ADD CONSTRAINT "findings_dataset_id_monitoring_datasets_id_fk" FOREIGN KEY ("dataset_id") REFERENCES "app"."monitoring_datasets"("id") ON DELETE no action ON UPDATE no action;