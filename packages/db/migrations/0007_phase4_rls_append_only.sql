ALTER TABLE app.monitoring_datasets ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE app.monitoring_observations ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE app.finding_observations ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE app.finding_reviews ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE FUNCTION app.reject_change() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION '% is append-only', TG_TABLE_NAME; END $$;
--> statement-breakpoint
CREATE TRIGGER finding_reviews_no_change BEFORE UPDATE OR DELETE ON app.finding_reviews FOR EACH ROW EXECUTE FUNCTION app.reject_change();
--> statement-breakpoint
CREATE TRIGGER finding_reviews_no_truncate BEFORE TRUNCATE ON app.finding_reviews FOR EACH STATEMENT EXECUTE FUNCTION app.reject_change();