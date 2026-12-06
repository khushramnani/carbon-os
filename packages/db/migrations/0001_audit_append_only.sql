ALTER TABLE app.organizations ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE app.profiles ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE app.organization_members ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE app.files ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE app.projects ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
ALTER TABLE app.audit_events ENABLE ROW LEVEL SECURITY;
--> statement-breakpoint
CREATE FUNCTION app.audit_events_append_only() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN RAISE EXCEPTION 'audit_events is append-only'; END $$;
--> statement-breakpoint
CREATE TRIGGER audit_events_no_update_delete BEFORE UPDATE OR DELETE ON app.audit_events
  FOR EACH ROW EXECUTE FUNCTION app.audit_events_append_only();
--> statement-breakpoint
CREATE TRIGGER audit_events_no_truncate BEFORE TRUNCATE ON app.audit_events
  FOR EACH STATEMENT EXECUTE FUNCTION app.audit_events_append_only();
