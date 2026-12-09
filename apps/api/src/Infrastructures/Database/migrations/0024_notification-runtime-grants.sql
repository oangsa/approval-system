DO $$
BEGIN
    IF to_regrole('approval_runtime') IS NOT NULL THEN
        GRANT SELECT, INSERT ON TABLE public.notifications TO approval_runtime;
        GRANT UPDATE (read_at) ON TABLE public.notifications TO approval_runtime;
    END IF;
END
$$;
