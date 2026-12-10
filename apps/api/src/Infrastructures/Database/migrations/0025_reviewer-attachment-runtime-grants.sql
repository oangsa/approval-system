DO $$
BEGIN
    IF to_regrole('approval_runtime') IS NOT NULL THEN
        GRANT SELECT, INSERT ON TABLE
            public.reviewer_delegations, public.assignment_events,
            public.assignment_idempotency_records, public.bulk_decision_batches,
            public.attachments, public.attachment_upload_reservations,
            public.attachment_cleanup_jobs
        TO approval_runtime;

        GRANT UPDATE (revoked_at, version) ON TABLE public.reviewer_delegations TO approval_runtime;
        GRANT UPDATE (results) ON TABLE public.bulk_decision_batches TO approval_runtime;
        GRANT DELETE ON TABLE public.attachments TO approval_runtime;
        GRANT UPDATE (status, updated_at, finalized_at, abandoned_at)
            ON TABLE public.attachment_upload_reservations TO approval_runtime;
        GRANT UPDATE (status, attempt_count, next_attempt_at, lease_expires_at,
            claim_token, last_error, updated_at, completed_at)
            ON TABLE public.attachment_cleanup_jobs TO approval_runtime;
    END IF;
END
$$;
