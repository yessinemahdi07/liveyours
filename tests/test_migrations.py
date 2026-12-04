import hashlib
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch

import migrations
from migrations import MigrationStateError, build_migration_plan, canonical_migration_checksum


class MigrationPlanningTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.directory = Path(self.temp.name)
        self.files = []
        for number in range(1, 4):
            path = self.directory / f"{number:04d}_step_{number}.sql"
            path.write_text(f"SELECT {number};\n", encoding="utf-8")
            self.files.append(path)

    def tearDown(self):
        self.temp.cleanup()

    def applied(self, *files):
        return [(path.name, canonical_migration_checksum(path.read_bytes())) for path in files]

    def test_valid_applied_prefix_returns_only_pending_migrations(self):
        pending = build_migration_plan(self.files, self.applied(*self.files[:2]), history_exists=True)
        self.assertEqual(pending, self.files[2:])

    def test_checksum_mismatch_fails_before_any_migration_is_selected(self):
        applied = [(self.files[0].name, "0" * 64)]
        with self.assertRaisesRegex(MigrationStateError, "[Cc]hecksum mismatch"):
            build_migration_plan(self.files, applied, history_exists=True)

    def test_non_prefix_or_gapped_applied_history_fails_closed(self):
        with self.assertRaisesRegex(MigrationStateError, "contiguous prefix"):
            build_migration_plan(self.files, self.applied(self.files[0], self.files[2]), history_exists=True)

    def test_unknown_recorded_migration_fails_closed(self):
        with self.assertRaisesRegex(MigrationStateError, "not present locally"):
            build_migration_plan(self.files, [("0009_future.sql", "abc")], history_exists=True)

    def test_missing_history_with_existing_liveyours_tables_fails_closed(self):
        with self.assertRaisesRegex(MigrationStateError, "without migration history"):
            build_migration_plan(self.files, [], history_exists=False, existing_application_tables={"tasks"})

    def test_fresh_database_without_history_can_plan_all_migrations(self):
        pending = build_migration_plan(self.files, [], history_exists=False)
        self.assertEqual(pending, self.files)

    def test_noncontiguous_local_migration_files_are_rejected(self):
        missing_middle = [self.files[0], self.files[2]]
        with self.assertRaisesRegex(MigrationStateError, "[Ll]ocal migration files"):
            build_migration_plan(missing_middle, [], history_exists=False)

    def test_migration_execution_error_rolls_back_transaction_and_never_commits(self):
        applied = self.applied(self.files[0])

        class Cursor:
            def __init__(self):
                self.result = None

            def __enter__(self):
                return self

            def __exit__(self, *_args):
                return False

            def execute(self, statement, _parameters=None):
                if statement.startswith("SELECT to_regclass"):
                    self.result = (True,)
                elif statement.startswith("SELECT version, checksum"):
                    self.result = applied
                elif statement.startswith("SELECT table_name"):
                    self.result = []
                elif statement.strip() == "SELECT 2;":
                    raise RuntimeError("synthetic migration failure")

            def fetchone(self):
                return self.result

            def fetchall(self):
                return self.result

        class Connection:
            def __init__(self):
                self.committed = False
                self.rolled_back = False
                self.closed = False

            def cursor(self):
                return Cursor()

            def commit(self):
                self.committed = True

            def rollback(self):
                self.rolled_back = True

            def close(self):
                self.closed = True

        connection = Connection()
        with patch.object(migrations.psycopg2, "connect", return_value=connection), patch.object(
            migrations, "MIGRATIONS_DIR", self.directory
        ):
            with self.assertRaisesRegex(RuntimeError, "transaction failed and was rolled back"):
                migrations.run_migrations("postgresql://synthetic.invalid/test")

        self.assertTrue(connection.rolled_back)
        self.assertFalse(connection.committed)
        self.assertTrue(connection.closed)

    def test_migration_runner_requires_explicit_migration_database_url(self):
        with patch.object(migrations, "MIGRATION_DATABASE_URL", None), patch.object(
            migrations.psycopg2, "connect"
        ) as connect:
            with self.assertRaisesRegex(RuntimeError, "MIGRATION_DATABASE_URL is required"):
                migrations.run_migrations()
        connect.assert_not_called()


class CanonicalMigrationChecksumTests(unittest.TestCase):
    def test_lf_and_crlf_contents_have_the_same_checksum(self):
        lf = b"CREATE TABLE sample (id INTEGER);\nSELECT 1;\n"
        crlf = lf.replace(b"\n", b"\r\n")

        self.assertEqual(canonical_migration_checksum(lf), canonical_migration_checksum(crlf))

    def test_standalone_carriage_returns_normalize_to_lf(self):
        mixed = b"SELECT 1;\rSELECT 2;\r\nSELECT 3;\n"
        normalized = b"SELECT 1;\nSELECT 2;\nSELECT 3;\n"

        self.assertEqual(canonical_migration_checksum(mixed), hashlib.sha256(normalized).hexdigest())

    def test_different_sql_content_has_a_different_checksum(self):
        self.assertNotEqual(
            canonical_migration_checksum(b"SELECT 1;\n"),
            canonical_migration_checksum(b"SELECT 2;\n"),
        )

    def test_checksum_calculation_does_not_modify_the_file(self):
        with tempfile.TemporaryDirectory() as temp_dir:
            path = Path(temp_dir) / "0001_example.sql"
            original = b"SELECT 1;\r\n"
            path.write_bytes(original)

            canonical_migration_checksum(path.read_bytes())

            self.assertEqual(path.read_bytes(), original)

    def test_existing_migrations_match_verified_database_checksums(self):
        expected = {
            "0001_initial_schema.sql": "5bc8562272159447aa77aa71aed98628e8e82217c5de304ea16664a3bc970d4c",
            "0002_reversible_deletes.sql": "00ef5afa2d20eea148a40ff4be5709a58eff97814d971a95fccfb42b2d056132",
            "0003_private_data_api.sql": "3535e4d8405597234dd8195e0e2815bf774736172142f64ddb996f2841265c80",
            "0004_monthly_objectives.sql": "9d9bb88e4be8aa31694e420fbeb4a1a991d8d4e511054595221c3e24c94bad77",
        }

        actual = {
            path.name: canonical_migration_checksum(path.read_bytes())
            for path in sorted(migrations.MIGRATIONS_DIR.glob("000[1-4]_*.sql"))
        }

        self.assertEqual(actual, expected)

    def test_recorded_prefix_passes_for_lf_and_crlf_working_trees(self):
        originals = sorted(migrations.MIGRATIONS_DIR.glob("000[1-4]_*.sql"))
        applied = [
            (path.name, canonical_migration_checksum(path.read_bytes()))
            for path in originals
        ]

        for newline in (b"\n", b"\r\n"):
            with self.subTest(newline=newline), tempfile.TemporaryDirectory() as temp_dir:
                copied = []
                for original in originals:
                    sql = original.read_bytes().replace(b"\r\n", b"\n").replace(b"\r", b"\n")
                    if newline == b"\r\n":
                        sql = sql.replace(b"\n", b"\r\n")
                    target = Path(temp_dir) / original.name
                    target.write_bytes(sql)
                    copied.append(target)

                self.assertEqual(
                    build_migration_plan(copied, applied, history_exists=True),
                    [],
                )

    def test_altered_applied_migration_still_fails_checksum_validation(self):
        original = migrations.MIGRATIONS_DIR / "0001_initial_schema.sql"
        applied_checksum = canonical_migration_checksum(original.read_bytes())
        with tempfile.TemporaryDirectory() as temp_dir:
            altered = Path(temp_dir) / original.name
            altered.write_bytes(original.read_bytes() + b"-- changed\n")

            with self.assertRaisesRegex(MigrationStateError, "[Cc]hecksum mismatch"):
                build_migration_plan(
                    [altered],
                    [(altered.name, applied_checksum)],
                    history_exists=True,
                )

    def test_pending_migrations_store_canonical_checksums_and_execute_original_bytes(self):
        first_four = [
            "0001_initial_schema.sql",
            "0002_reversible_deletes.sql",
            "0003_private_data_api.sql",
            "0004_monthly_objectives.sql",
        ]
        pending_names = [
            "0005_opportunity_ingestion.sql",
            "0006_opportunity_review.sql",
            "0007_candidate_intelligence.sql",
        ]
        inserted = []
        executed_sql = []

        class Cursor:
            result = None

            def __enter__(self):
                return self

            def __exit__(self, *_args):
                return False

            def execute(self, statement, parameters=None):
                if statement.startswith("SELECT to_regclass"):
                    self.result = (True,)
                elif statement.startswith("SELECT version, checksum"):
                    self.result = applied
                elif statement.startswith("SELECT table_name"):
                    self.result = []
                elif statement.startswith("INSERT INTO liveyours_private.schema_migrations"):
                    inserted.append(parameters)
                elif statement in [value.decode("utf-8") for value in pending_bytes.values()]:
                    executed_sql.append(statement)

            def fetchone(self):
                return self.result

            def fetchall(self):
                return self.result

        class Connection:
            def cursor(self):
                return Cursor()

            def commit(self):
                pass

            def rollback(self):
                pass

            def close(self):
                pass

        with tempfile.TemporaryDirectory() as temp_dir:
            directory = Path(temp_dir)
            files = []
            for name in first_four:
                path = directory / name
                path.write_bytes(f"SELECT '{name}';\n".encode())
                files.append(path)
            pending_bytes = {}
            for name in pending_names:
                path = directory / name
                sql = f"SELECT '{name}';\n".encode().replace(b"\n", b"\r\n")
                path.write_bytes(sql)
                pending_bytes[name] = sql
                files.append(path)
            applied = [
                (path.name, canonical_migration_checksum(path.read_bytes()))
                for path in files[:4]
            ]

            with patch.object(migrations.psycopg2, "connect", return_value=Connection()), patch.object(
                migrations, "MIGRATIONS_DIR", directory
            ):
                applied_now = migrations.run_migrations("postgresql://synthetic.invalid/test")

            expected_rows = [
                (name, canonical_migration_checksum(pending_bytes[name]))
                for name in pending_names
            ]
            self.assertEqual(applied_now, pending_names)
            self.assertEqual(inserted, expected_rows)
            self.assertEqual(executed_sql, [pending_bytes[name].decode("utf-8") for name in pending_names])


class OpportunitySourceMigrationTests(unittest.TestCase):
    def test_source_registry_migration_is_additive_and_protected(self):
        migration = Path(__file__).resolve().parents[1] / "migrations" / "0008_opportunity_source_registry.sql"
        sql = migration.read_text(encoding="utf-8").lower()
        for expected in (
            "create table if not exists opportunity_registered_sources",
            "create table if not exists opportunity_registered_source_categories",
            "create table if not exists opportunity_ingestion_runs",
            "create table if not exists opportunity_feed_entries",
            "unique (source_id, idempotency_key)",
            "unique (source_id, source_entry_key)",
            "enable row level security",
            "revoke all on table",
        ):
            with self.subTest(expected=expected):
                self.assertIn(expected, sql)
        for forbidden in ("drop table", "truncate ", "delete from", "update opportunity_"):
            self.assertNotIn(forbidden, sql)

    def test_migration_plan_keeps_m7_and_application_schemas_pending_after_m6(self):
        files = sorted((Path(__file__).resolve().parents[1] / "migrations").glob("*.sql"))
        applied = [
            (path.name, canonical_migration_checksum(path.read_bytes()))
            for path in files[:7]
        ]
        pending = build_migration_plan(files, applied, history_exists=True)
        self.assertEqual([path.name for path in pending], [
            "0008_opportunity_source_registry.sql", "0009_applications.sql",
            "0010_runtime_role.sql", "0011_application_documents.sql", "0012_application_lifecycle.sql",
            "0013_durable_jobs_notifications.sql", "0014_scheduled_source_ingestion.sql",
            "0015_telegram_notification_delivery.sql",
            "0016_notification_preferences_and_events.sql",
            "0017_opportunity_city_locations.sql",
        ])

    def test_city_location_migration_is_additive_and_guards_coordinates(self):
        path = Path(__file__).resolve().parents[1] / "migrations" / "0017_opportunity_city_locations.sql"
        sql = path.read_text(encoding="utf-8").lower()
        for expected in (
            "add column location_city text", "add column location_latitude double precision",
            "add column location_longitude double precision", "location_coordinate_pair_check",
            "location_latitude_check", "location_longitude_check", "opportunities_city_location_idx",
        ):
            self.assertIn(expected, sql)
        for forbidden in ("drop table", "truncate ", "delete from", "update opportunities"):
            self.assertNotIn(forbidden, sql)

    def test_runtime_role_migration_is_non_login_and_keeps_migration_schema_private(self):
        path = Path(__file__).resolve().parents[1] / "migrations" / "0010_runtime_role.sql"
        sql = path.read_text(encoding="utf-8").lower()
        self.assertIn("create role liveyours_runtime", sql)
        self.assertIn("nologin inherit", sql)
        self.assertIn("nosuperuser", sql)
        self.assertIn("nobypassrls", sql)
        self.assertIn("grant select, insert, update, delete on all tables in schema public", sql)
        self.assertIn("create policy liveyours_runtime_access", sql)
        self.assertIn("to liveyours_runtime using (true) with check (true)", sql)
        self.assertNotIn("grant all on schema liveyours_private", sql)
        self.assertNotIn("password", sql)

    def test_application_lifecycle_migration_adds_statuses_without_rewriting_records(self):
        path = Path(__file__).resolve().parents[1] / "migrations" / "0012_application_lifecycle.sql"
        sql = path.read_text(encoding="utf-8").lower()
        self.assertIn("alter table applications", sql)
        for status in ("ready_to_apply", "under_review", "interview", "assessment", "offer", "withdrawn", "expired", "archived"):
            with self.subTest(status=status):
                self.assertIn(f"'{status}'", sql)
        self.assertNotIn("update applications", sql)
        self.assertNotIn("delete from applications", sql)

    def test_durable_jobs_and_notifications_are_idempotent_and_runtime_protected(self):
        path = Path(__file__).resolve().parents[1] / "migrations" / "0013_durable_jobs_notifications.sql"
        sql = path.read_text(encoding="utf-8").lower()
        for marker in (
            "create table background_jobs",
            "unique (job_type, idempotency_key)",
            "create index background_jobs_claim_idx",
            "create table in_app_notifications",
            "idempotency_key text not null unique",
            "enable row level security",
            "create policy background_jobs_runtime_access",
            "create policy in_app_notifications_runtime_access",
            "from anon",
            "from authenticated",
        ):
            with self.subTest(marker=marker):
                self.assertIn(marker, sql)
        self.assertNotIn("drop table", sql)
        self.assertNotIn("delete from", sql)

    def test_scheduled_source_migration_bounds_refresh_and_extends_job_types(self):
        path = Path(__file__).resolve().parents[1] / "migrations" / "0014_scheduled_source_ingestion.sql"
        sql = path.read_text(encoding="utf-8").lower()
        self.assertIn("refresh_interval_minutes", sql)
        self.assertIn("between 60 and 10080", sql)
        self.assertIn("'source_ingestion'", sql)
        self.assertIn("background_jobs_active_source_idx", sql)
        self.assertNotIn("drop table", sql)
        self.assertNotIn("delete from", sql)

    def test_telegram_delivery_migration_is_opt_in_and_private(self):
        path = Path(__file__).resolve().parents[1] / "migrations" / "0015_telegram_notification_delivery.sql"
        sql = path.read_text(encoding="utf-8").lower()
        for marker in (
            "'telegram_notification'",
            "create table notification_deliveries",
            "references in_app_notifications(id) on delete cascade",
            "enable row level security",
            "create policy notification_deliveries_runtime_access",
            "grant select, insert, update, delete on table notification_deliveries to liveyours_runtime",
        ):
            with self.subTest(marker=marker):
                self.assertIn(marker, sql)
        self.assertNotIn("drop table", sql)
        self.assertNotIn("delete from", sql)


if __name__ == "__main__":
    unittest.main()
