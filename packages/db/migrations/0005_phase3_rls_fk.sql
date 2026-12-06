ALTER TABLE app.evidence_items ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE app.evidence_files ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE app.project_requirements ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE app.requirement_evidence_links ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE app.findings ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE app.finding_requirements ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE app.finding_evidence ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE app.projects ADD CONSTRAINT projects_methodology_version_fk FOREIGN KEY (methodology_version_id) REFERENCES app.methodology_versions(id);