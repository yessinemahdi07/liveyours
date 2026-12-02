-- Single-owner candidate intelligence. Writes go through the authenticated Flask API.
CREATE TABLE candidate_profile_versions (
    id BIGSERIAL PRIMARY KEY,
    profile_version INTEGER NOT NULL UNIQUE CHECK (profile_version > 0),
    profile_data JSONB NOT NULL CHECK (jsonb_typeof(profile_data) = 'object'),
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE candidate_evidence (
    evidence_id TEXT NOT NULL,
    profile_version_id BIGINT NOT NULL REFERENCES candidate_profile_versions(id) ON DELETE RESTRICT,
    evidence_type TEXT NOT NULL CHECK (evidence_type IN (
        'certificate', 'project', 'internship', 'employment', 'academic_record',
        'language_test', 'publication', 'portfolio', 'other'
    )),
    title TEXT NOT NULL CHECK (length(trim(title)) > 0),
    evidence_date DATE,
    verification_status TEXT NOT NULL CHECK (verification_status IN (
        'self_reported', 'unverified', 'pending', 'verified', 'conflicting'
    )),
    source TEXT,
    document_id INTEGER REFERENCES files(id) ON DELETE SET NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (evidence_id, profile_version_id)
);
CREATE INDEX candidate_evidence_version_idx ON candidate_evidence (profile_version_id, evidence_type);

CREATE TABLE opportunity_requirements (
    id BIGSERIAL PRIMARY KEY,
    opportunity_id BIGINT NOT NULL REFERENCES opportunities(id) ON DELETE CASCADE,
    opportunity_version INTEGER NOT NULL CHECK (opportunity_version > 0),
    requirement_type TEXT NOT NULL CHECK (requirement_type IN (
        'education', 'degree_level', 'field_of_study', 'grade', 'technical_skill',
        'experience_years', 'language', 'nationality', 'residency', 'funding_condition',
        'required_document', 'other'
    )),
    original_text TEXT NOT NULL CHECK (length(trim(original_text)) > 0),
    normalized_data JSONB NOT NULL DEFAULT '{}'::JSONB CHECK (jsonb_typeof(normalized_data) = 'object'),
    mandatory BOOLEAN,
    source_id BIGINT REFERENCES opportunity_sources(id) ON DELETE SET NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX opportunity_requirements_current_idx
    ON opportunity_requirements (opportunity_id, opportunity_version, requirement_type);

ALTER TABLE opportunities ADD COLUMN opportunity_version INTEGER NOT NULL DEFAULT 1
    CHECK (opportunity_version > 0);

CREATE FUNCTION liveyours_bump_opportunity_version() RETURNS trigger AS $$
BEGIN
    IF NEW.opportunity_version <> OLD.opportunity_version OR
       (to_jsonb(NEW) - ARRAY['opportunity_version', 'updated_at'])
       IS DISTINCT FROM (to_jsonb(OLD) - ARRAY['opportunity_version', 'updated_at']) THEN
        NEW.opportunity_version := OLD.opportunity_version + 1;
        NEW.updated_at := CURRENT_TIMESTAMP;
    END IF;
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE FUNCTION liveyours_copy_opportunity_requirements() RETURNS trigger AS $$
BEGIN
    IF NEW.opportunity_version <> OLD.opportunity_version THEN
        INSERT INTO opportunity_requirements
            (opportunity_id, opportunity_version, requirement_type, original_text, normalized_data, mandatory, source_id)
        SELECT opportunity_id, NEW.opportunity_version, requirement_type, original_text, normalized_data, mandatory, source_id
        FROM opportunity_requirements
        WHERE opportunity_id = NEW.id AND opportunity_version = OLD.opportunity_version;
    END IF;
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;
CREATE TRIGGER opportunities_version_before_update
    BEFORE UPDATE ON opportunities FOR EACH ROW EXECUTE FUNCTION liveyours_bump_opportunity_version();
CREATE TRIGGER opportunities_requirements_after_update
    AFTER UPDATE ON opportunities FOR EACH ROW EXECUTE FUNCTION liveyours_copy_opportunity_requirements();

CREATE TABLE opportunity_assessments (
    id BIGSERIAL PRIMARY KEY,
    opportunity_id BIGINT NOT NULL REFERENCES opportunities(id) ON DELETE RESTRICT,
    opportunity_version INTEGER NOT NULL,
    profile_version_id BIGINT NOT NULL REFERENCES candidate_profile_versions(id) ON DELETE RESTRICT,
    opportunity_snapshot JSONB NOT NULL CHECK (jsonb_typeof(opportunity_snapshot) = 'object'),
    requirement_snapshot JSONB NOT NULL CHECK (jsonb_typeof(requirement_snapshot) = 'array'),
    eligibility JSONB NOT NULL CHECK (jsonb_typeof(eligibility) = 'object'),
    competitiveness JSONB NOT NULL CHECK (jsonb_typeof(competitiveness) = 'object'),
    recommendations JSONB NOT NULL DEFAULT '[]'::JSONB CHECK (jsonb_typeof(recommendations) = 'array'),
    provider_name TEXT,
    model_name TEXT,
    assessed_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX opportunity_assessments_history_idx
    ON opportunity_assessments (opportunity_id, assessed_at DESC);

CREATE FUNCTION liveyours_assessment_immutable() RETURNS trigger AS $$
BEGIN
    RAISE EXCEPTION 'assessment snapshots are immutable';
END;
$$ LANGUAGE plpgsql;
CREATE TRIGGER opportunity_assessments_immutable
    BEFORE UPDATE OR DELETE ON opportunity_assessments
    FOR EACH ROW EXECUTE FUNCTION liveyours_assessment_immutable();

CREATE TRIGGER candidate_profile_versions_immutable
    BEFORE UPDATE OR DELETE ON candidate_profile_versions
    FOR EACH ROW EXECUTE FUNCTION liveyours_assessment_immutable();
CREATE TRIGGER candidate_evidence_immutable
    BEFORE UPDATE OR DELETE ON candidate_evidence
    FOR EACH ROW EXECUTE FUNCTION liveyours_assessment_immutable();

CREATE TABLE readiness_roadmap_actions (
    id BIGSERIAL PRIMARY KEY,
    assessment_id BIGINT NOT NULL REFERENCES opportunity_assessments(id) ON DELETE CASCADE,
    title TEXT NOT NULL CHECK (length(trim(title)) > 0),
    reason TEXT NOT NULL,
    supported_opportunity_ids BIGINT[] NOT NULL DEFAULT ARRAY[]::BIGINT[],
    priority TEXT NOT NULL CHECK (priority IN ('high', 'medium', 'low')),
    estimated_effort TEXT NOT NULL,
    milestones JSONB NOT NULL DEFAULT '[]'::JSONB CHECK (jsonb_typeof(milestones) = 'array'),
    status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'in_progress', 'completed', 'dismissed')),
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX readiness_roadmap_status_idx ON readiness_roadmap_actions (status, priority, created_at DESC);

ALTER TABLE candidate_profile_versions ENABLE ROW LEVEL SECURITY;
ALTER TABLE candidate_evidence ENABLE ROW LEVEL SECURITY;
ALTER TABLE opportunity_requirements ENABLE ROW LEVEL SECURITY;
ALTER TABLE opportunity_assessments ENABLE ROW LEVEL SECURITY;
ALTER TABLE readiness_roadmap_actions ENABLE ROW LEVEL SECURITY;

DO $$
BEGIN
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
        REVOKE ALL ON TABLE candidate_profile_versions, candidate_evidence, opportunity_requirements,
            opportunity_assessments, readiness_roadmap_actions FROM anon;
        REVOKE ALL ON SEQUENCE candidate_profile_versions_id_seq, opportunity_requirements_id_seq,
            opportunity_assessments_id_seq, readiness_roadmap_actions_id_seq FROM anon;
    END IF;
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
        REVOKE ALL ON TABLE candidate_profile_versions, candidate_evidence, opportunity_requirements,
            opportunity_assessments, readiness_roadmap_actions FROM authenticated;
        REVOKE ALL ON SEQUENCE candidate_profile_versions_id_seq, opportunity_requirements_id_seq,
            opportunity_assessments_id_seq, readiness_roadmap_actions_id_seq FROM authenticated;
    END IF;
END $$;
