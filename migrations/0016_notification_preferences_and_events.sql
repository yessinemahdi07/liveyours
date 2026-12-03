-- Add single-owner channel preferences and the remaining career workflow event types.
ALTER TABLE in_app_notifications
    DROP CONSTRAINT in_app_notifications_notification_type_check,
    ADD CONSTRAINT in_app_notifications_notification_type_check
        CHECK (notification_type IN (
            'application_deadline', 'application_follow_up', 'opportunity_match',
            'application_status', 'ingestion_summary', 'automation_failure', 'telegram_test'
        ));

ALTER TABLE notification_deliveries
    DROP CONSTRAINT notification_deliveries_status_check,
    ADD CONSTRAINT notification_deliveries_status_check
        CHECK (status IN ('queued', 'sending', 'sent', 'failed'));

ALTER TABLE notification_deliveries
    ADD COLUMN sending_at TIMESTAMPTZ;

CREATE TABLE notification_preferences (
    notification_type TEXT PRIMARY KEY CHECK (notification_type IN (
        'application_deadline', 'application_follow_up', 'opportunity_match',
        'application_status', 'ingestion_summary', 'automation_failure', 'telegram_test'
    )),
    in_app_enabled BOOLEAN NOT NULL DEFAULT TRUE,
    telegram_enabled BOOLEAN NOT NULL DEFAULT FALSE,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

INSERT INTO notification_preferences (notification_type, in_app_enabled, telegram_enabled)
VALUES
    ('application_deadline', TRUE, TRUE),
    ('application_follow_up', TRUE, TRUE),
    ('opportunity_match', TRUE, TRUE),
    ('application_status', TRUE, TRUE),
    ('ingestion_summary', TRUE, TRUE),
    ('automation_failure', TRUE, TRUE),
    ('telegram_test', TRUE, FALSE)
ON CONFLICT (notification_type) DO NOTHING;

ALTER TABLE notification_preferences ENABLE ROW LEVEL SECURITY;
CREATE POLICY notification_preferences_runtime_access ON notification_preferences
    FOR ALL TO liveyours_runtime USING (true) WITH CHECK (true);
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE notification_preferences TO liveyours_runtime;

DO $$
BEGIN
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
        REVOKE ALL ON TABLE notification_preferences FROM anon;
    END IF;
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
        REVOKE ALL ON TABLE notification_preferences FROM authenticated;
    END IF;
END $$;
