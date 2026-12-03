-- Extend the owner-entered application workflow without changing existing status values.
ALTER TABLE applications
    DROP CONSTRAINT applications_status_check;

ALTER TABLE applications
    ADD CONSTRAINT applications_status_check CHECK (status IN (
        'saved', 'interested', 'preparing', 'ready_to_apply', 'submitted',
        'under_review', 'interviewing', 'interview', 'assessment', 'offer',
        'accepted', 'rejected', 'withdrawn', 'expired', 'archived'
    ));
