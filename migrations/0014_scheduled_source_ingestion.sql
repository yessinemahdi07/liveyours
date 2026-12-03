-- Configure bounded feed refreshes and allow them through the durable job queue.
UPDATE opportunity_registered_sources
   SET ingestion_config = jsonb_set(
       COALESCE(ingestion_config, '{}'::jsonb),
       '{refresh_interval_minutes}',
       to_jsonb(CASE
           WHEN COALESCE(ingestion_config->>'refresh_interval_minutes', '') ~ '^[0-9]{1,5}$'
           THEN CASE
               WHEN (ingestion_config->>'refresh_interval_minutes')::integer BETWEEN 60 AND 10080
               THEN (ingestion_config->>'refresh_interval_minutes')::integer
               ELSE 360
           END
           ELSE 360
       END),
       true
   );

ALTER TABLE opportunity_registered_sources
    ADD CONSTRAINT opportunity_registered_sources_refresh_interval_check
    CHECK ((ingestion_config->>'refresh_interval_minutes')::integer BETWEEN 60 AND 10080);

ALTER TABLE background_jobs
    DROP CONSTRAINT background_jobs_job_type_check,
    ADD CONSTRAINT background_jobs_job_type_check
        CHECK (job_type IN ('deadline_scan', 'source_ingestion'));

CREATE INDEX background_jobs_active_source_idx
    ON background_jobs ((payload->>'source_id'))
    WHERE job_type = 'source_ingestion' AND status IN ('queued', 'retry', 'running');
