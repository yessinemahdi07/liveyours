-- Persist AI extraction and human review state without changing source history.
ALTER TABLE opportunity_ingestion_items
    ADD COLUMN IF NOT EXISTS extracted_data JSONB NOT NULL DEFAULT '{}'::JSONB,
    ADD COLUMN IF NOT EXISTS extraction_schema_version TEXT,
    ADD COLUMN IF NOT EXISTS provider_name TEXT,
    ADD COLUMN IF NOT EXISTS model_name TEXT,
    ADD COLUMN IF NOT EXISTS processing_attempts SMALLINT NOT NULL DEFAULT 0,
    ADD COLUMN IF NOT EXISTS last_processing_error TEXT,
    ADD COLUMN IF NOT EXISTS possible_duplicate_opportunity_id BIGINT REFERENCES opportunities(id) ON DELETE SET NULL,
    ADD COLUMN IF NOT EXISTS processing_started_at TIMESTAMPTZ,
    ADD COLUMN IF NOT EXISTS processed_at TIMESTAMPTZ,
    ADD COLUMN IF NOT EXISTS reviewed_at TIMESTAMPTZ;

ALTER TABLE opportunity_ingestion_items
    DROP CONSTRAINT IF EXISTS opportunity_ingestion_items_processing_status_check;

UPDATE opportunity_ingestion_items
SET processing_status = CASE processing_status
    WHEN 'needs_review' THEN 'pending_review'
    WHEN 'detected' THEN 'processed'
    ELSE processing_status
END;

ALTER TABLE opportunity_ingestion_items
    ALTER COLUMN processing_status SET DEFAULT 'pending_review',
    ADD CONSTRAINT opportunity_ingestion_items_processing_status_check
        CHECK (processing_status IN (
            'pending_review', 'processing', 'processed', 'needs_correction',
            'approved', 'rejected', 'duplicate', 'promoted', 'failed'
        )),
    ADD CONSTRAINT opportunity_ingestion_items_processing_attempts_check
        CHECK (processing_attempts BETWEEN 0 AND 5);

ALTER TABLE opportunities
    ADD COLUMN IF NOT EXISTS requirements TEXT,
    ADD COLUMN IF NOT EXISTS language_requirements TEXT,
    ADD COLUMN IF NOT EXISTS stipend_details TEXT,
    ADD COLUMN IF NOT EXISTS availability_status TEXT NOT NULL DEFAULT 'unknown';

ALTER TABLE opportunities
    ADD CONSTRAINT opportunities_availability_status_check
        CHECK (availability_status IN ('active', 'closed', 'unknown'));

ALTER TABLE opportunity_deadlines
    ADD COLUMN IF NOT EXISTS precision TEXT NOT NULL DEFAULT 'unknown',
    ADD COLUMN IF NOT EXISTS verification_status TEXT NOT NULL DEFAULT 'unverified';

ALTER TABLE opportunity_deadlines
    ADD CONSTRAINT opportunity_deadlines_precision_check
        CHECK (precision IN ('date', 'date_time', 'month', 'unknown')),
    ADD CONSTRAINT opportunity_deadlines_verification_status_check
        CHECK (verification_status IN ('unverified', 'pending', 'verified', 'conflicting'));

CREATE INDEX IF NOT EXISTS opportunity_items_review_status_idx
    ON opportunity_ingestion_items (processing_status, batch_id, id);
CREATE INDEX IF NOT EXISTS opportunity_items_possible_duplicate_idx
    ON opportunity_ingestion_items (possible_duplicate_opportunity_id)
    WHERE possible_duplicate_opportunity_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS opportunities_availability_status_idx
    ON opportunities (availability_status, updated_at DESC);
