-- Separate web-runtime access from the privileged migration connection.
DO $$
DECLARE
    existing_role RECORD;
    protected_table RECORD;
BEGIN
    SELECT rolsuper, rolcreaterole, rolcreatedb, rolcanlogin, rolbypassrls
      INTO existing_role
      FROM pg_roles
     WHERE rolname = 'liveyours_runtime';

    IF NOT FOUND THEN
        CREATE ROLE liveyours_runtime
            NOLOGIN INHERIT NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS;
    ELSIF existing_role.rolsuper OR existing_role.rolcreaterole OR existing_role.rolcreatedb
          OR existing_role.rolcanlogin OR existing_role.rolbypassrls THEN
        RAISE EXCEPTION 'liveyours_runtime exists with unsafe role attributes';
    END IF;
END $$;

GRANT USAGE ON SCHEMA public TO liveyours_runtime;
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO liveyours_runtime;
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO liveyours_runtime;
REVOKE ALL ON SCHEMA liveyours_private FROM liveyours_runtime;
REVOKE ALL ON ALL TABLES IN SCHEMA liveyours_private FROM liveyours_runtime;
REVOKE ALL ON ALL SEQUENCES IN SCHEMA liveyours_private FROM liveyours_runtime;

ALTER DEFAULT PRIVILEGES IN SCHEMA public
    GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO liveyours_runtime;
ALTER DEFAULT PRIVILEGES IN SCHEMA public
    GRANT USAGE, SELECT ON SEQUENCES TO liveyours_runtime;

DO $$
DECLARE
    protected_table RECORD;
BEGIN
    FOR protected_table IN
        SELECT c.relname
          FROM pg_class c
          JOIN pg_namespace n ON n.oid = c.relnamespace
         WHERE n.nspname = 'public'
           AND c.relkind IN ('r', 'p')
           AND c.relrowsecurity
    LOOP
        IF NOT EXISTS (
            SELECT 1 FROM pg_policies
             WHERE schemaname = 'public'
               AND tablename = protected_table.relname
               AND policyname = 'liveyours_runtime_access'
        ) THEN
            EXECUTE format(
                'CREATE POLICY liveyours_runtime_access ON public.%I FOR ALL TO liveyours_runtime USING (true) WITH CHECK (true)',
                protected_table.relname
            );
        END IF;
    END LOOP;
END $$;
