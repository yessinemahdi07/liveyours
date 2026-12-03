-- Persist periodic background work and idempotent in-app notification records.
CREATE TABLE background_jobs (
    id BIGSERIAL PRIMARY KEY,
    job_type TEXT NOT NULL CHECK (job_type IN ('deadline_scan')),
    idempotency_key TEXT NOT NULL CHECK (length(idempotency_key) BETWEEN 8 AND 160),
    payload JSONB NOT NULL DEFAULT '{}'::JSONB CHECK (jsonb_typeof(payload) = 'object'),
    status TEXT NOT NULL DEFAULT 'queued'
        CHECK (status IN ('queued', 'running', 'retry', 'succeeded', 'dead')),
    attempts INTEGER NOT NULL DEFAULT 0 CHECK (attempts >= 0),
    max_attempts INTEGER NOT NULL DEFAULT 6 CHECK (max_attempts BETWEEN 1 AND 10),
    available_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    lease_owner TEXT,
    lease_expires_at TIMESTAMPTZ,
    last_error_code TEXT CHECK (last_error_code IS NULL OR length(last_error_code) <= 80),
    result JSONB NOT NULL DEFAULT '{}'::JSONB CHECK (jsonb_typeof(result) = 'object'),
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    started_at TIMESTAMPTZ,
    finished_at TIMESTAMPTZ,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    UNIQUE (job_type, idempotency_key),
    CHECK ((status = 'running') = (lease_owner IS NOT NULL AND lease_expires_at IS NOT NULL)),
    CHECK ((status IN ('succeeded', 'dead')) = (finished_at IS NOT NULL))
);

CREATE INDEX background_jobs_claim_idx
    ON background_jobs (available_at, created_at, id)
    WHERE status IN ('queued', 'retry', 'running');

CREATE TABLE in_app_notifications (
    id BIGSERIAL PRIMARY KEY,
    notification_type TEXT NOT NULL CHECK (notification_type IN ('application_deadline', 'application_follow_up')),
    title TEXT NOT NULL CHECK (length(trim(title)) BETWEEN 1 AND 160),
    body TEXT NOT NULL CHECK (length(trim(body)) BETWEEN 1 AND 1000),
    target_path TEXT NOT NULL CHECK (
        target_path LIKE '/%' AND target_path NOT LIKE '//%' AND position(chr(92) in target_path) = 0
    ),
    idempotency_key TEXT NOT NULL UNIQUE CHECK (length(idempotency_key) BETWEEN 8 AND 200),
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    read_at TIMESTAMPTZ
);

CREATE INDEX in_app_notifications_unread_idx
    ON in_app_notifications (created_at DESC, id DESC) WHERE read_at IS NULL;

ALTER TABLE background_jobs ENABLE ROW LEVEL SECURITY;
ALTER TABLE in_app_notifications ENABLE ROW LEVEL SECURITY;

CREATE POLICY background_jobs_runtime_access ON background_jobs
    FOR ALL TO liveyours_runtime USING (true) WITH CHECK (true);
CREATE POLICY in_app_notifications_runtime_access ON in_app_notifications
    FOR ALL TO liveyours_runtime USING (true) WITH CHECK (true);

DO $$
BEGIN
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
        REVOKE ALL ON TABLE background_jobs, in_app_notifications FROM anon;
        REVOKE ALL ON SEQUENCE background_jobs_id_seq, in_app_notifications_id_seq FROM anon;
    END IF;
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
        REVOKE ALL ON TABLE background_jobs, in_app_notifications FROM authenticated;
        REVOKE ALL ON SEQUENCE background_jobs_id_seq, in_app_notifications_id_seq FROM authenticated;
    END IF;
END $$;
