-- ONLY for a plain (non-Supabase) local TEST Postgres. Run BEFORE the migrations.
-- Never run this on a Supabase project: it already has these objects.
-- Migration 20261024020000_admin_realtime expects Supabase's roles and auth.uid().
DO $$
BEGIN
  IF to_regnamespace('auth') IS NOT NULL THEN
    RAISE EXCEPTION 'An auth schema already exists. This is not a plain Postgres database; stopping.';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN CREATE ROLE anon NOLOGIN; END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN CREATE ROLE authenticated NOLOGIN; END IF;
END
$$;
CREATE SCHEMA auth;
CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS 'SELECT NULL::uuid';
