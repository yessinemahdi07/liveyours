"""Apply the app's ordered, checksum-verified PostgreSQL migrations."""

import hashlib
import os
from pathlib import Path
import re

import psycopg2
from dotenv import load_dotenv

load_dotenv()

MIGRATION_DATABASE_URL = os.environ.get("MIGRATION_DATABASE_URL")
MIGRATIONS_DIR = Path(__file__).parent / "migrations"
LOCK_ID = 731042031


def canonical_migration_checksum(sql_bytes: bytes) -> str:
    """Hash migration SQL after normalizing platform-specific line endings."""
    canonical_bytes = sql_bytes.replace(b"\r\n", b"\n").replace(b"\r", b"\n")
    return hashlib.sha256(canonical_bytes).hexdigest()


class MigrationStateError(RuntimeError):
    """Migration files and the recorded database state cannot be reconciled safely."""


def _migration_table_names(migration_files: list[Path]) -> list[str]:
    names = set()
    for path in migration_files:
        sql = re.sub(r"--[^\n]*|/\*.*?\*/", "", path.read_text(encoding="utf-8"), flags=re.S)
        names.update(
            match.group(1).split(".")[-1].strip('"').lower()
            for match in re.finditer(r"CREATE\s+TABLE\s+(?:IF\s+NOT\s+EXISTS\s+)?([\w.]+)", sql, re.I)
        )
    return sorted(names)


def build_migration_plan(
    migration_files: list[Path],
    applied_migrations: list[tuple[str, str]],
    *,
    history_exists: bool,
    existing_application_tables: set[str] | None = None,
) -> list[Path]:
    """Return pending files only when local files and recorded history form a valid prefix."""
    ordered = sorted(migration_files)
    versions = []
    by_name = {}
    for path in ordered:
        match = re.fullmatch(r"(\d{4})_[A-Za-z0-9][A-Za-z0-9_-]*\.sql", path.name)
        if not match:
            raise MigrationStateError("Local migration files must use a four-digit ordered filename.")
        versions.append(int(match.group(1)))
        by_name[path.name] = path
    if versions != list(range(1, len(versions) + 1)):
        raise MigrationStateError("Local migration files must form a contiguous sequence starting at 0001.")

    recorded = {}
    for version, checksum in applied_migrations:
        if version in recorded:
            raise MigrationStateError("Migration history contains a duplicate version.")
        recorded[version] = checksum
    if not history_exists and recorded:
        raise MigrationStateError("Migration records were supplied while the history table is absent.")
    if not history_exists and existing_application_tables:
        raise MigrationStateError("LiveYours tables exist without migration history; reconcile the database before startup.")
    if history_exists and not recorded and existing_application_tables:
        raise MigrationStateError("LiveYours tables exist without applied migration records; reconcile the database before startup.")

    unknown = sorted(set(recorded) - set(by_name))
    if unknown:
        raise MigrationStateError(f"Recorded migration is not present locally: {unknown[0]}.")
    applied_names = sorted(recorded)
    expected_prefix = [path.name for path in ordered[:len(applied_names)]]
    if applied_names != expected_prefix:
        raise MigrationStateError("Recorded migrations must form a contiguous prefix of local migration files.")
    for name, checksum in recorded.items():
        actual = canonical_migration_checksum(by_name[name].read_bytes())
        if checksum != actual:
            raise MigrationStateError(f"Checksum mismatch for recorded migration: {name}.")
    return ordered[len(applied_names):]


def run_migrations(database_url: str | None = None) -> list[str]:
    url = database_url or MIGRATION_DATABASE_URL
    if not url:
        raise RuntimeError("MIGRATION_DATABASE_URL is required to run database migrations")

    applied_now: list[str] = []
    try:
        connection = psycopg2.connect(url, connect_timeout=10)
    except Exception as exc:
        sqlstate = getattr(exc, "pgcode", None) or "unavailable"
        raise RuntimeError(f"PostgreSQL connection failed ({type(exc).__name__}, SQLSTATE {sqlstate}).") from None
    try:
        # A transaction-scoped advisory lock also works through Supavisor's
        # transaction pooler (the common Supabase DATABASE_URL on port 6543).
        # Keep the complete schema update atomic so concurrent startup processes
        # cannot race between migration check and application.
        with connection.cursor() as cursor:
            cursor.execute("SET LOCAL lock_timeout = '15s'")
            cursor.execute("SET LOCAL statement_timeout = '180s'")
            cursor.execute("SELECT pg_advisory_xact_lock(%s)", (LOCK_ID,))
            migration_files = sorted(MIGRATIONS_DIR.glob("*.sql"))
            cursor.execute("SELECT to_regclass('liveyours_private.schema_migrations')")
            history_exists = cursor.fetchone()[0] is not None
            applied = []
            if history_exists:
                cursor.execute("SELECT version, checksum FROM liveyours_private.schema_migrations ORDER BY version")
                applied = cursor.fetchall()
            table_names = _migration_table_names(migration_files)
            cursor.execute(
                """SELECT table_name FROM information_schema.tables
                   WHERE table_schema = 'public' AND table_type = 'BASE TABLE' AND table_name = ANY(%s)""",
                (table_names,),
            )
            existing_tables = {row[0].lower() for row in cursor.fetchall()}
            pending = build_migration_plan(
                migration_files,
                applied,
                history_exists=history_exists,
                existing_application_tables=existing_tables,
            )
            if not history_exists:
                cursor.execute("CREATE SCHEMA IF NOT EXISTS liveyours_private")
                cursor.execute("""
                    CREATE TABLE liveyours_private.schema_migrations (
                        version TEXT PRIMARY KEY,
                        checksum TEXT NOT NULL,
                        applied_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
                    )
                """)
            for migration_file in pending:
                sql_bytes = migration_file.read_bytes()
                checksum = canonical_migration_checksum(sql_bytes)
                version = migration_file.name
                cursor.execute(sql_bytes.decode("utf-8"))
                cursor.execute(
                    "INSERT INTO liveyours_private.schema_migrations (version, checksum) VALUES (%s, %s)",
                    (version, checksum),
                )
                applied_now.append(version)
        connection.commit()
    except Exception as exc:
        connection.rollback()
        if isinstance(exc, MigrationStateError):
            raise
        sqlstate = getattr(exc, "pgcode", None) or "unavailable"
        raise RuntimeError(f"Migration transaction failed and was rolled back ({type(exc).__name__}, SQLSTATE {sqlstate}).") from None
    finally:
        connection.close()
    return applied_now


if __name__ == "__main__":
    applied_versions = run_migrations()
    print(f"Migration run completed. Applied {len(applied_versions)} migration(s).")
