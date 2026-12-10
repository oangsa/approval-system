DO $$
BEGIN
    IF to_regrole('approval_runtime') IS NOT NULL THEN
        GRANT SELECT, INSERT ON TABLE public.request_comments TO approval_runtime;
    END IF;
END
$$;
