-- Persist immutable document revisions within the single-owner application workspace.
CREATE TABLE application_documents (
    id BIGSERIAL PRIMARY KEY,
    application_id BIGINT NOT NULL REFERENCES applications(id) ON DELETE CASCADE,
    document_type TEXT NOT NULL CHECK (document_type IN (
        'cv', 'cover_letter', 'motivation_letter', 'statement_of_purpose',
        'research_statement', 'recruiter_email', 'project_description'
    )),
    version INTEGER NOT NULL CHECK (version > 0),
    content TEXT NOT NULL CHECK (length(content) BETWEEN 1 AND 50000),
    profile_version_id BIGINT REFERENCES candidate_profile_versions(id) ON DELETE SET NULL,
    opportunity_version INTEGER NOT NULL CHECK (opportunity_version > 0),
    source_facts JSONB NOT NULL DEFAULT '{}'::JSONB CHECK (jsonb_typeof(source_facts) = 'object'),
    approval_status TEXT NOT NULL DEFAULT 'draft' CHECK (approval_status IN ('draft', 'approved')),
    approved_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    UNIQUE (application_id, document_type, version),
    CHECK ((approval_status = 'approved') = (approved_at IS NOT NULL))
);

CREATE INDEX application_documents_history_idx
    ON application_documents (application_id, document_type, version DESC);

ALTER TABLE application_documents ENABLE ROW LEVEL SECURITY;
CREATE POLICY application_documents_runtime_access ON application_documents
    FOR ALL TO liveyours_runtime
    USING (true)
    WITH CHECK (true);

DO $$
BEGIN
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
        REVOKE ALL ON TABLE application_documents FROM anon;
        REVOKE ALL ON SEQUENCE application_documents_id_seq FROM anon;
    END IF;
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
        REVOKE ALL ON TABLE application_documents FROM authenticated;
        REVOKE ALL ON SEQUENCE application_documents_id_seq FROM authenticated;
    END IF;
END $$;
