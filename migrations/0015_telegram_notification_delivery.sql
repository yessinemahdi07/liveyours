-- Add an opt-in durable delivery record and worker job for Telegram reminders.
ALTER TABLE background_jobs
    DROP CONSTRAINT background_jobs_job_type_check,
    ADD CONSTRAINT background_jobs_job_type_check
        CHECK (job_type IN ('deadline_scan', 'source_ingestion', 'telegram_notification'));

CREATE TABLE notification_deliveries (
    notification_id BIGINT PRIMARY KEY REFERENCES in_app_notifications(id) ON DELETE CASCADE,
    status TEXT NOT NULL DEFAULT 'queued' CHECK (status IN ('queued', 'sent', 'failed')),
    attempt_count INTEGER NOT NULL DEFAULT 0 CHECK (attempt_count BETWEEN 0 AND 10),
    telegram_message_id BIGINT CHECK (telegram_message_id IS NULL OR telegram_message_id > 0),
    last_error_code TEXT CHECK (last_error_code IS NULL OR length(last_error_code) <= 80),
    queued_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    sent_at TIMESTAMPTZ,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CHECK ((status = 'sent') = (sent_at IS NOT NULL))
);

CREATE INDEX notification_deliveries_queued_idx
    ON notification_deliveries (queued_at, notification_id)
    WHERE status = 'queued';

ALTER TABLE notification_deliveries ENABLE ROW LEVEL SECURITY;
CREATE POLICY notification_deliveries_runtime_access ON notification_deliveries
    FOR ALL TO liveyours_runtime USING (true) WITH CHECK (true);
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE notification_deliveries TO liveyours_runtime;

DO $$
BEGIN
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
        REVOKE ALL ON TABLE notification_deliveries FROM anon;
    END IF;
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
        REVOKE ALL ON TABLE notification_deliveries FROM authenticated;
    END IF;
END $$;
