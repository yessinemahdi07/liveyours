CREATE TABLE IF NOT EXISTS opportunities (
    id BIGSERIAL PRIMARY KEY,
    title TEXT NOT NULL CHECK (length(trim(title)) > 0),
    description TEXT,
    organization TEXT,
    country TEXT,
    opportunity_type TEXT,
    level TEXT,
    field TEXT,
    funding_type TEXT,
    funding_amount NUMERIC(14, 2) CHECK (funding_amount IS NULL OR funding_amount >= 0),
    currency CHAR(3),
    stipend_available BOOLEAN,
    stipend_amount NUMERIC(14, 2) CHECK (stipend_amount IS NULL OR stipend_amount >= 0),
    coverage TEXT,
    eligibility_requirements TEXT,
    application_url TEXT,
    official_source_url TEXT,
    verification_status TEXT NOT NULL DEFAULT 'unverified'
        CHECK (verification_status IN ('unverified', 'pending', 'verified', 'rejected', 'conflicting')),
    application_status TEXT NOT NULL DEFAULT 'not_started'
        CHECK (application_status IN ('not_started', 'preparing', 'submitted', 'interview', 'offer', 'rejected', 'withdrawn', 'archived')),
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS opportunity_categories (
    id TEXT PRIMARY KEY CHECK (id IN (
        'internships', 'fellowships', 'phd', 'masters', 'work', 'cdi',
        'free_online_courses', 'scholarships'
    )),
    label TEXT NOT NULL UNIQUE
);

INSERT INTO opportunity_categories (id, label) VALUES
    ('internships', 'Internships'),
    ('fellowships', 'Fellowships'),
    ('phd', 'PhD'),
    ('masters', 'Master''s'),
    ('work', 'Work'),
    ('cdi', 'CDI'),
    ('free_online_courses', 'Free online courses'),
    ('scholarships', 'Scholarships')
ON CONFLICT (id) DO UPDATE SET label = EXCLUDED.label;

CREATE TABLE IF NOT EXISTS opportunity_category_links (
    opportunity_id BIGINT NOT NULL REFERENCES opportunities(id) ON DELETE CASCADE,
    category_id TEXT NOT NULL REFERENCES opportunity_categories(id) ON DELETE RESTRICT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (opportunity_id, category_id)
);

CREATE TABLE IF NOT EXISTS opportunity_ingestion_batches (
    id BIGSERIAL PRIMARY KEY,
    original_pasted_text TEXT NOT NULL CHECK (length(trim(original_pasted_text)) > 0),
    supplied_source_url TEXT,
    request_hash CHAR(64) NOT NULL,
    idempotency_key TEXT NOT NULL UNIQUE,
    processing_status TEXT NOT NULL DEFAULT 'processing'
        CHECK (processing_status IN ('processing', 'completed', 'partial_failure', 'failed')),
    total_detected_items INTEGER NOT NULL DEFAULT 0 CHECK (total_detected_items >= 0),
    successful_items INTEGER NOT NULL DEFAULT 0 CHECK (successful_items >= 0),
    failed_items INTEGER NOT NULL DEFAULT 0 CHECK (failed_items >= 0),
    CHECK (successful_items + failed_items <= total_detected_items),
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS opportunity_ingestion_items (
    id BIGSERIAL PRIMARY KEY,
    batch_id BIGINT NOT NULL REFERENCES opportunity_ingestion_batches(id) ON DELETE CASCADE,
    candidate_title TEXT,
    candidate_description TEXT NOT NULL DEFAULT '',
    original_excerpt TEXT NOT NULL,
    associated_urls TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
    candidate_classification TEXT,
    processing_status TEXT NOT NULL DEFAULT 'needs_review'
        CHECK (processing_status IN ('needs_review', 'detected', 'failed')),
    error_code TEXT,
    resulting_opportunity_id BIGINT REFERENCES opportunities(id) ON DELETE SET NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS opportunity_sources (
    id BIGSERIAL PRIMARY KEY,
    opportunity_id BIGINT REFERENCES opportunities(id) ON DELETE SET NULL,
    source_type TEXT NOT NULL CHECK (source_type IN ('pasted_text', 'submitted_url')),
    source_url TEXT,
    original_text TEXT NOT NULL,
    extracted_page_text TEXT,
    content_hash CHAR(64) NOT NULL,
    verification_status TEXT NOT NULL DEFAULT 'unverified'
        CHECK (verification_status IN ('unverified', 'verified', 'inaccessible', 'conflicting')),
    last_verified_at TIMESTAMPTZ,
    ingestion_item_id BIGINT NOT NULL REFERENCES opportunity_ingestion_items(id) ON DELETE CASCADE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CHECK (length(trim(original_text)) > 0),
    CHECK (
        (source_type = 'submitted_url' AND source_url IS NOT NULL)
        OR (source_type = 'pasted_text' AND source_url IS NULL)
    )
);

CREATE TABLE IF NOT EXISTS opportunity_deadlines (
    id BIGSERIAL PRIMARY KEY,
    opportunity_id BIGINT NOT NULL REFERENCES opportunities(id) ON DELETE CASCADE,
    deadline_type TEXT NOT NULL CHECK (deadline_type IN (
        'application', 'scholarship', 'admission', 'funding', 'registration',
        'event', 'interview', 'other'
    )),
    deadline_date DATE,
    deadline_at TIMESTAMPTZ,
    original_text TEXT,
    timezone TEXT,
    deadline_state TEXT NOT NULL DEFAULT 'unknown'
        CHECK (deadline_state IN ('exact', 'approximate', 'ambiguous', 'rolling', 'unknown', 'expired')),
    confidence NUMERIC(4, 3) CHECK (confidence IS NULL OR confidence BETWEEN 0 AND 1),
    source_id BIGINT REFERENCES opportunity_sources(id) ON DELETE SET NULL,
    is_current BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CHECK (deadline_state <> 'exact' OR deadline_date IS NOT NULL OR deadline_at IS NOT NULL)
);

CREATE INDEX IF NOT EXISTS opportunities_status_created_idx
    ON opportunities (verification_status, created_at DESC);
CREATE INDEX IF NOT EXISTS opportunity_category_links_category_idx
    ON opportunity_category_links (category_id, opportunity_id);
CREATE INDEX IF NOT EXISTS opportunity_batches_created_idx
    ON opportunity_ingestion_batches (created_at DESC);
CREATE INDEX IF NOT EXISTS opportunity_items_batch_idx
    ON opportunity_ingestion_items (batch_id, id);
CREATE INDEX IF NOT EXISTS opportunity_sources_opportunity_idx
    ON opportunity_sources (opportunity_id, created_at DESC);
CREATE INDEX IF NOT EXISTS opportunity_sources_ingestion_item_idx
    ON opportunity_sources (ingestion_item_id, id);
CREATE INDEX IF NOT EXISTS opportunity_deadlines_current_date_idx
    ON opportunity_deadlines (deadline_date, opportunity_id)
    WHERE is_current AND deadline_date IS NOT NULL;
CREATE INDEX IF NOT EXISTS opportunity_deadlines_current_time_idx
    ON opportunity_deadlines (deadline_at, opportunity_id)
    WHERE is_current AND deadline_at IS NOT NULL;
CREATE INDEX IF NOT EXISTS opportunity_deadlines_type_state_idx
    ON opportunity_deadlines (deadline_type, deadline_state, opportunity_id)
    WHERE is_current;

ALTER TABLE opportunities ENABLE ROW LEVEL SECURITY;
ALTER TABLE opportunity_categories ENABLE ROW LEVEL SECURITY;
ALTER TABLE opportunity_category_links ENABLE ROW LEVEL SECURITY;
ALTER TABLE opportunity_ingestion_batches ENABLE ROW LEVEL SECURITY;
ALTER TABLE opportunity_ingestion_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE opportunity_sources ENABLE ROW LEVEL SECURITY;
ALTER TABLE opportunity_deadlines ENABLE ROW LEVEL SECURITY;

DO $$
BEGIN
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
        REVOKE ALL ON TABLE
            opportunities, opportunity_categories, opportunity_category_links,
            opportunity_ingestion_batches, opportunity_ingestion_items,
            opportunity_sources, opportunity_deadlines FROM anon;
        REVOKE ALL ON SEQUENCE
            opportunities_id_seq, opportunity_ingestion_batches_id_seq,
            opportunity_ingestion_items_id_seq, opportunity_sources_id_seq,
            opportunity_deadlines_id_seq FROM anon;
    END IF;
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
        REVOKE ALL ON TABLE
            opportunities, opportunity_categories, opportunity_category_links,
            opportunity_ingestion_batches, opportunity_ingestion_items,
            opportunity_sources, opportunity_deadlines FROM authenticated;
        REVOKE ALL ON SEQUENCE
            opportunities_id_seq, opportunity_ingestion_batches_id_seq,
            opportunity_ingestion_items_id_seq, opportunity_sources_id_seq,
            opportunity_deadlines_id_seq FROM authenticated;
    END IF;
END $$;
