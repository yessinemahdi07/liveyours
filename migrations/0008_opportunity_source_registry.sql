CREATE TABLE IF NOT EXISTS opportunity_registered_sources (
    id BIGSERIAL PRIMARY KEY,
    name TEXT NOT NULL CHECK (length(trim(name)) BETWEEN 1 AND 160),
    source_type TEXT NOT NULL CHECK (source_type IN ('rss', 'atom', 'manual')),
    source_url TEXT,
    source_category TEXT NOT NULL DEFAULT 'other'
        CHECK (source_category IN ('university', 'research', 'employer', 'job_board', 'scholarship', 'linkedin', 'other')),
    geographic_scope TEXT,
    country TEXT,
    enabled BOOLEAN NOT NULL DEFAULT TRUE,
    ingestion_config JSONB NOT NULL DEFAULT '{"max_entries": 25}'::jsonb
        CHECK (jsonb_typeof(ingestion_config) = 'object'),
    last_attempted_at TIMESTAMPTZ,
    last_succeeded_at TIMESTAMPTZ,
    last_status TEXT NOT NULL DEFAULT 'never'
        CHECK (last_status IN ('never', 'running', 'succeeded', 'partial_failure', 'failed')),
    last_error_code TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CHECK (source_type = 'manual'
        OR (source_type IN ('rss', 'atom') AND source_url IS NOT NULL))
);

CREATE TABLE IF NOT EXISTS opportunity_registered_source_categories (
    source_id BIGINT NOT NULL REFERENCES opportunity_registered_sources(id) ON DELETE CASCADE,
    category_id TEXT NOT NULL REFERENCES opportunity_categories(id) ON DELETE RESTRICT,
    PRIMARY KEY (source_id, category_id)
);

CREATE TABLE IF NOT EXISTS opportunity_ingestion_runs (
    id BIGSERIAL PRIMARY KEY,
    source_id BIGINT NOT NULL REFERENCES opportunity_registered_sources(id) ON DELETE RESTRICT,
    idempotency_key TEXT NOT NULL CHECK (length(idempotency_key) BETWEEN 8 AND 128),
    request_hash CHAR(64) NOT NULL,
    status TEXT NOT NULL DEFAULT 'queued'
        CHECK (status IN ('queued', 'running', 'succeeded', 'partial_failure', 'failed')),
    batch_id BIGINT REFERENCES opportunity_ingestion_batches(id) ON DELETE SET NULL,
    discovered_count INTEGER NOT NULL DEFAULT 0 CHECK (discovered_count >= 0),
    created_count INTEGER NOT NULL DEFAULT 0 CHECK (created_count >= 0),
    duplicate_count INTEGER NOT NULL DEFAULT 0 CHECK (duplicate_count >= 0),
    error_code TEXT,
    started_at TIMESTAMPTZ,
    finished_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    UNIQUE (source_id, idempotency_key)
);

CREATE TABLE IF NOT EXISTS opportunity_feed_entries (
    id BIGSERIAL PRIMARY KEY,
    source_id BIGINT NOT NULL REFERENCES opportunity_registered_sources(id) ON DELETE RESTRICT,
    run_id BIGINT NOT NULL REFERENCES opportunity_ingestion_runs(id) ON DELETE CASCADE,
    source_entry_key CHAR(64) NOT NULL,
    content_hash CHAR(64) NOT NULL,
    entry_title TEXT NOT NULL DEFAULT '',
    entry_url TEXT,
    published_at TEXT,
    ingestion_item_id BIGINT REFERENCES opportunity_ingestion_items(id) ON DELETE SET NULL,
    first_seen_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    last_seen_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    UNIQUE (source_id, source_entry_key)
);

CREATE INDEX IF NOT EXISTS opportunity_registered_sources_enabled_idx
    ON opportunity_registered_sources (enabled, source_type, id);
CREATE INDEX IF NOT EXISTS opportunity_ingestion_runs_source_created_idx
    ON opportunity_ingestion_runs (source_id, created_at DESC);
CREATE INDEX IF NOT EXISTS opportunity_feed_entries_item_idx
    ON opportunity_feed_entries (ingestion_item_id);
CREATE INDEX IF NOT EXISTS opportunity_feed_entries_content_idx
    ON opportunity_feed_entries (content_hash, id);

ALTER TABLE opportunity_registered_sources ENABLE ROW LEVEL SECURITY;
ALTER TABLE opportunity_registered_source_categories ENABLE ROW LEVEL SECURITY;
ALTER TABLE opportunity_ingestion_runs ENABLE ROW LEVEL SECURITY;
ALTER TABLE opportunity_feed_entries ENABLE ROW LEVEL SECURITY;

DO $$
BEGIN
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
        REVOKE ALL ON TABLE opportunity_registered_sources, opportunity_registered_source_categories,
            opportunity_ingestion_runs, opportunity_feed_entries FROM anon;
        REVOKE ALL ON SEQUENCE opportunity_registered_sources_id_seq,
            opportunity_ingestion_runs_id_seq, opportunity_feed_entries_id_seq FROM anon;
    END IF;
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
        REVOKE ALL ON TABLE opportunity_registered_sources, opportunity_registered_source_categories,
            opportunity_ingestion_runs, opportunity_feed_entries FROM authenticated;
        REVOKE ALL ON SEQUENCE opportunity_registered_sources_id_seq,
            opportunity_ingestion_runs_id_seq, opportunity_feed_entries_id_seq FROM authenticated;
    END IF;
END $$;
