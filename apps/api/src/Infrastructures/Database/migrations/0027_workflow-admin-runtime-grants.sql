DO $$
BEGIN
    IF to_regrole('approval_runtime') IS NOT NULL THEN
        -- Apply the workflow, configuration and account grants already listed
        -- in deploy/runtime-grants.sql to existing restricted deployments.
        GRANT UPDATE (activated_at) ON TABLE public.approval_stages TO approval_runtime;
        GRANT UPDATE (reviewer_id, updated_at, due_at) ON TABLE public.approval_slots TO approval_runtime;

        GRANT SELECT, INSERT ON TABLE
            public.approval_policies, public.configuration_audit_events,
            public.policy_idempotency_records, public.request_type_idempotency_records
        TO approval_runtime;
        GRANT INSERT ON TABLE
            public.request_types, public.request_type_versions, public.approval_policy_versions,
            public.reviewer_assignment_rules, public.budget_policies
        TO approval_runtime;
        GRANT UPDATE (version, is_enabled, draft, published_version_id) ON TABLE public.approval_policies TO approval_runtime;
        GRANT UPDATE (is_active) ON TABLE public.approval_policy_versions TO approval_runtime;
        GRANT UPDATE (department_id, reviewer_id, reviewer_user_ids, is_active, version)
            ON TABLE public.reviewer_assignment_rules TO approval_runtime;
        GRANT UPDATE (type_id, department_id, max_amount, is_active, version)
            ON TABLE public.budget_policies TO approval_runtime;
        GRANT UPDATE (is_enabled, published_version_id, version, draft, updated_at)
            ON TABLE public.request_types TO approval_runtime;

        GRANT INSERT ON TABLE public.users, public.user_roles, public.departments, public.department_memberships TO approval_runtime;
        GRANT DELETE ON TABLE public.user_roles TO approval_runtime;
        GRANT UPDATE (display_name, is_active, password_hash, version, updated_at) ON TABLE public.users TO approval_runtime;
        GRANT UPDATE (name, is_active, version) ON TABLE public.departments TO approval_runtime;
        GRANT UPDATE (is_primary, is_active) ON TABLE public.department_memberships TO approval_runtime;
        GRANT SELECT, INSERT ON TABLE public.account_recovery_proofs TO approval_runtime;
        GRANT UPDATE (consumed_at, revoked_at) ON TABLE public.account_recovery_proofs TO approval_runtime;
    END IF;
END
$$;
