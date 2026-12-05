-- Enforce notification and scheduled job event immutability, plus B02 legacy SLA deadline backfill.
CREATE FUNCTION public.protect_notification_immutability() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    IF TG_OP = 'DELETE' THEN
        RAISE EXCEPTION 'Notifications cannot be deleted' USING ERRCODE = '23514';
    END IF;
    IF (to_jsonb(NEW) - 'read_at') IS DISTINCT FROM (to_jsonb(OLD) - 'read_at') THEN
        RAISE EXCEPTION 'Notification content and identity are immutable' USING ERRCODE = '23514';
    END IF;
    IF OLD.read_at IS NOT NULL AND NEW.read_at IS DISTINCT FROM OLD.read_at THEN
        RAISE EXCEPTION 'Notification read_at cannot be modified once set' USING ERRCODE = '23514';
    END IF;
    RETURN NEW;
END $$;
--> statement-breakpoint
CREATE TRIGGER immutable_notification BEFORE UPDATE OR DELETE ON public.notifications FOR EACH ROW EXECUTE FUNCTION public.protect_notification_immutability();
--> statement-breakpoint
CREATE FUNCTION public.protect_scheduled_job_event_immutability() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    RAISE EXCEPTION 'Scheduled job events are immutable' USING ERRCODE = '23514';
END $$;
--> statement-breakpoint
CREATE TRIGGER immutable_scheduled_job_event BEFORE UPDATE OR DELETE ON public.scheduled_job_events FOR EACH ROW EXECUTE FUNCTION public.protect_scheduled_job_event_immutability();
--> statement-breakpoint
CREATE FUNCTION public.bangkok_business_due_at(start_at timestamptz, business_minutes integer) RETURNS timestamptz LANGUAGE plpgsql STABLE AS $$
DECLARE
    bangkok_ts timestamp;
    bangkok_date date;
    day_of_week integer;
    time_of_day_us bigint;
    weekday_index bigint;
    business_start_us constant bigint := 32400000000;
    business_end_us constant bigint := 61200000000;
    business_day_us constant bigint := 28800000000;
    remaining_us bigint;
    remaining_in_day_us bigint;
    leftover_us bigint;
    full_days bigint;
    remainder_us bigint;
    business_days_to_advance bigint;
    final_offset_us bigint;
    target_weekday_total bigint;
    calendar_days_to_add integer;
    total_us bigint;
BEGIN
    IF start_at IS NULL THEN
        RETURN NULL;
    END IF;
    IF business_minutes IS NULL OR business_minutes <= 0 THEN
        RETURN start_at;
    END IF;

    bangkok_ts := start_at AT TIME ZONE 'Asia/Bangkok';
    bangkok_date := bangkok_ts::date;
    day_of_week := EXTRACT(DOW FROM bangkok_date)::integer;
    time_of_day_us := round(EXTRACT(EPOCH FROM (bangkok_ts - bangkok_date::timestamp)) * 1000000)::bigint;

    IF day_of_week = 6 THEN
        bangkok_date := bangkok_date + 2;
        weekday_index := 0;
        time_of_day_us := business_start_us;
    ELSIF day_of_week = 0 THEN
        bangkok_date := bangkok_date + 1;
        weekday_index := 0;
        time_of_day_us := business_start_us;
    ELSIF time_of_day_us < business_start_us THEN
        weekday_index := day_of_week - 1;
        time_of_day_us := business_start_us;
    ELSIF time_of_day_us >= business_end_us THEN
        bangkok_date := bangkok_date + CASE WHEN day_of_week = 5 THEN 3 ELSE 1 END;
        weekday_index := CASE WHEN day_of_week = 5 THEN 0 ELSE day_of_week END;
        time_of_day_us := business_start_us;
    ELSE
        weekday_index := day_of_week - 1;
    END IF;

    remaining_us := business_minutes::bigint * 60000000;
    remaining_in_day_us := business_end_us - time_of_day_us;

    IF remaining_us <= remaining_in_day_us THEN
        total_us := time_of_day_us + remaining_us;
        RETURN (bangkok_date::timestamp + ((total_us / 1000000)::text || ' seconds ' || (total_us % 1000000)::text || ' microseconds')::interval) AT TIME ZONE 'Asia/Bangkok';
    END IF;

    leftover_us := remaining_us - remaining_in_day_us;
    full_days := leftover_us / business_day_us;
    remainder_us := leftover_us % business_day_us;

    IF remainder_us = 0 THEN
        business_days_to_advance := full_days;
        final_offset_us := business_day_us;
    ELSE
        business_days_to_advance := full_days + 1;
        final_offset_us := remainder_us;
    END IF;

    target_weekday_total := weekday_index + business_days_to_advance;
    calendar_days_to_add := ((target_weekday_total / 5) * 7 + (target_weekday_total % 5) - weekday_index)::integer;
    total_us := business_start_us + final_offset_us;

    RETURN ((bangkok_date + calendar_days_to_add)::timestamp + ((total_us / 1000000)::text || ' seconds ' || (total_us % 1000000)::text || ' microseconds')::interval) AT TIME ZONE 'Asia/Bangkok';
END $$;
--> statement-breakpoint
DO $$
DECLARE
    unresolved_count integer;
BEGIN
    UPDATE public.approval_slots AS sl
    SET due_at = public.bangkok_business_due_at(s.activated_at, s.sla_business_minutes)
    FROM public.approval_stages AS s
    JOIN public.approval_cycles AS c ON c.id = s.cycle_id
    JOIN public.requests AS r ON r.id = c.request_id
    WHERE sl.stage_id = s.id
      AND sl.status = 'ACTIONABLE'
      AND sl.due_at IS NULL
      AND s.status = 'ACTIVE'
      AND s.activated_at IS NOT NULL
      AND c.is_active = true
      AND r.status = 'PENDING';

    SELECT count(*)::integer INTO unresolved_count
    FROM public.approval_slots AS sl
    JOIN public.approval_stages AS s ON s.id = sl.stage_id
    JOIN public.approval_cycles AS c ON c.id = s.cycle_id
    JOIN public.requests AS r ON r.id = c.request_id
    WHERE sl.status = 'ACTIONABLE'
      AND sl.due_at IS NULL
      AND s.activated_at IS NULL
      AND c.is_active = true
      AND r.status = 'PENDING';

    IF unresolved_count > 0 THEN
        RAISE NOTICE 'Left % active ACTIONABLE approval_slots with NULL due_at because parent approval_stages.activated_at IS NULL', unresolved_count;
    END IF;
END $$;
