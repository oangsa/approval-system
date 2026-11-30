-- Recover existing routing timestamps from durable cycle/stage/decision evidence.
UPDATE approval_slots slot
SET created_at = cycle.created_at,
    updated_at = greatest(cycle.created_at, coalesce(stage.activated_at, cycle.created_at),
        coalesce((SELECT max(decision.decided_at) FROM approval_decisions decision WHERE decision.slot_id = slot.id), cycle.created_at))
FROM approval_stages stage JOIN approval_cycles cycle ON stage.cycle_id = cycle.id
WHERE slot.stage_id = stage.id;
--> statement-breakpoint
-- Assignment evidence and accepted reassignment replies are append-only.
CREATE TRIGGER immutable_assignment_event BEFORE UPDATE OR DELETE ON assignment_events FOR EACH ROW EXECUTE FUNCTION protect_accepted_history();
--> statement-breakpoint
CREATE TRIGGER immutable_assignment_reply BEFORE UPDATE OR DELETE ON assignment_idempotency_records FOR EACH ROW EXECUTE FUNCTION protect_accepted_history();
--> statement-breakpoint
CREATE FUNCTION protect_delegation_grant() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    IF TG_OP = 'DELETE' OR (to_jsonb(NEW) - 'revoked_at' - 'version') IS DISTINCT FROM (to_jsonb(OLD) - 'revoked_at' - 'version')
       OR OLD.revoked_at IS NOT NULL OR NEW.revoked_at IS NULL OR NEW.version <> OLD.version + 1 THEN
        RAISE EXCEPTION 'Delegation grants are immutable except versioned revocation' USING ERRCODE = '23514';
    END IF;
    RETURN NEW;
END $$;
--> statement-breakpoint
CREATE TRIGGER immutable_delegation_grant BEFORE UPDATE OR DELETE ON reviewer_delegations FOR EACH ROW EXECUTE FUNCTION protect_delegation_grant();
--> statement-breakpoint
CREATE FUNCTION protect_bulk_outcomes() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE position integer;
BEGIN
    IF TG_OP = 'DELETE' OR (to_jsonb(NEW) - 'results') IS DISTINCT FROM (to_jsonb(OLD) - 'results')
       OR jsonb_array_length(NEW.results) <> jsonb_array_length(OLD.results) + 1 OR jsonb_array_length(NEW.results) > 25 THEN
        RAISE EXCEPTION 'Bulk outcomes are append-only' USING ERRCODE = '23514';
    END IF;
    FOR position IN 0..jsonb_array_length(OLD.results)-1 LOOP
        IF (NEW.results -> position) IS DISTINCT FROM (OLD.results -> position) THEN
            RAISE EXCEPTION 'Accepted bulk outcomes are immutable' USING ERRCODE = '23514';
        END IF;
    END LOOP;
    RETURN NEW;
END $$;
--> statement-breakpoint
CREATE TRIGGER immutable_bulk_outcomes BEFORE UPDATE OR DELETE ON bulk_decision_batches FOR EACH ROW EXECUTE FUNCTION protect_bulk_outcomes();
