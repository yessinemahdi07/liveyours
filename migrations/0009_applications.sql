-- Track the user's application workflow independently of the canonical opportunity state.
CREATE TABLE IF NOT EXISTS applications (
    id BIGSERIAL PRIMARY KEY,
    opportunity_id BIGINT NOT NULL UNIQUE REFERENCES opportunities(id) ON DELETE RESTRICT,
    status TEXT NOT NULL DEFAULT 'saved'
        CHECK (status IN ('saved', 'interested', 'preparing', 'submitted', 'interviewing', 'accepted', 'rejected')),
    application_deadline DATE,
    application_url TEXT,
    submitted_at DATE,
    notes TEXT NOT NULL DEFAULT '' CHECK (length(notes) <= 10000),
    required_documents JSONB NOT NULL DEFAULT '[]'::JSONB
        CHECK (jsonb_typeof(required_documents) = 'array' AND jsonb_array_length(required_documents) <= 40),
    contact_name TEXT CHECK (contact_name IS NULL OR length(contact_name) <= 160),
    contact_email TEXT CHECK (contact_email IS NULL OR length(contact_email) <= 254),
    next_action TEXT CHECK (next_action IS NULL OR length(next_action) <= 500),
    next_action_at DATE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS application_events (
    id BIGSERIAL PRIMARY KEY,
    application_id BIGINT NOT NULL REFERENCES applications(id) ON DELETE CASCADE,
    event_type TEXT NOT NULL CHECK (event_type IN ('note', 'contact', 'interview', 'outcome', 'other')),
    content TEXT NOT NULL CHECK (length(trim(content)) BETWEEN 1 AND 4000),
    occurred_at DATE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS applications_status_deadline_idx
    ON applications (status, application_deadline, updated_at DESC);
CREATE INDEX IF NOT EXISTS applications_next_action_idx
    ON applications (next_action_at, id)
    WHERE next_action_at IS NOT NULL;
CREATE INDEX IF NOT EXISTS application_events_timeline_idx
    ON application_events (application_id, occurred_at DESC, id DESC);

ALTER TABLE applications ENABLE ROW LEVEL SECURITY;
ALTER TABLE application_events ENABLE ROW LEVEL SECURITY;

DO $$
BEGIN
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
        REVOKE ALL ON TABLE applications, application_events FROM anon;
        REVOKE ALL ON SEQUENCE applications_id_seq, application_events_id_seq FROM anon;
    END IF;
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
        REVOKE ALL ON TABLE applications, application_events FROM authenticated;
        REVOKE ALL ON SEQUENCE applications_id_seq, application_events_id_seq FROM authenticated;
    END IF;
END $$;
