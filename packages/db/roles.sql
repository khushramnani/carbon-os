-- Run AFTER migrations, as the migrator/owner role, and again after any migration that adds tables. Idempotent.
-- Creates the runtime role, grants only what the app needs, and opens RLS to that role alone.
-- Supabase's anon/authenticated roles get nothing in schema app (the Data API must not reach these tables).
-- Set the password separately:  ALTER ROLE carbonos_app PASSWORD '...';

DO $$ BEGIN
  IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname = 'carbonos_app') THEN CREATE ROLE carbonos_app LOGIN; END IF;
END $$;

REVOKE ALL ON SCHEMA app FROM PUBLIC;
DO $$ DECLARE r text; BEGIN
  FOR r IN SELECT rolname FROM pg_roles WHERE rolname IN ('anon', 'authenticated') LOOP
    EXECUTE format('REVOKE ALL ON SCHEMA app FROM %I', r);
    EXECUTE format('REVOKE ALL ON ALL TABLES IN SCHEMA app FROM %I', r);
    EXECUTE format('REVOKE ALL ON ALL SEQUENCES IN SCHEMA app FROM %I', r);
  END LOOP;
END $$;

GRANT USAGE ON SCHEMA app TO carbonos_app;
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA app TO carbonos_app;
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA app TO carbonos_app;
-- Append-only tables: the app can read and add rows, never change or remove them (triggers enforce this too).
REVOKE UPDATE, DELETE, TRUNCATE ON app.audit_events, app.finding_reviews FROM carbonos_app;

-- RLS stays enabled on every table. The only policy lets carbonos_app through; every other role is denied.
DO $$ DECLARE t text; BEGIN
  FOR t IN SELECT tablename FROM pg_tables WHERE schemaname = 'app' LOOP
    EXECUTE format('DROP POLICY IF EXISTS carbonos_app_all ON app.%I', t);
    EXECUTE format('CREATE POLICY carbonos_app_all ON app.%I TO carbonos_app USING (true) WITH CHECK (true)', t);
  END LOOP;
END $$;
