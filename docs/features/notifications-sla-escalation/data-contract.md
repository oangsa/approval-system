# Data Contract — Issue #15: Notifications, SLA & Admin Escalation

**Status:** Implemented & migrated (`0022` / `0023`)\
**Baseline Migration:** `0021_parallel_bloodstorm.sql` (including PR #98 `b4ceadb` and PR #99 `03d5eab`)\
**Target Migrations:** `0022_notifications-and-scheduled-job-events.sql` and `0023_notifications-immutability-and-sla-backfill.sql` (existing migrations `0000`–`0021` remain unmodified)

---

## 1. Tables & Constraints (`0022` & `0023`)

### 1.1 `public.notifications`

| Column | Type | Constraints / Default |
| --- | --- | --- |
| `id` | `uuid` | `PRIMARY KEY` |
| `recipient_id` | `uuid` | `NOT NULL REFERENCES public.users(id)` |
| `logical_event_key` | `text` | `NOT NULL` |
| `kind` | `text` | `NOT NULL CHECK (kind IN ('TASK_ASSIGNED', 'TASK_REASSIGNED', 'REQUEST_APPROVED', 'REQUEST_REJECTED', 'REQUEST_RETURNED', 'REQUEST_WITHDRAWN', 'TASK_OVERDUE_REMINDER', 'TASK_ESCALATED'))` |
| `title` | `text` | `NOT NULL CHECK (char_length(btrim(title)) BETWEEN 1 AND 200)` |
| `message` | `text` | `NOT NULL CHECK (char_length(btrim(message)) BETWEEN 1 AND 1000)` |
| `request_id` | `uuid` | `NULL REFERENCES public.requests(id)` |
| `task_id` | `uuid` | `NULL REFERENCES public.approval_slots(id)` |
| `created_at` | `timestamptz` | `NOT NULL DEFAULT now()` |
| `read_at` | `timestamptz` | `NULL` |

- **Deduplication Unique Constraint:** `notifications_recipient_logical_event_uidx` on `(recipient_id, logical_event_key)`. Guarantees at-most-once logical notification per recipient across retries, replays, and concurrent SLA runs (`AC-043`, `AC-048`, `DB-14`, `CX-13`).
- **Indexes:**
  - `notifications_recipient_created_id_idx` on `(recipient_id, created_at DESC, id ASC)` — deterministic inbox pagination.
  - `notifications_recipient_unread_idx` partial index on `(recipient_id, created_at DESC, id ASC) WHERE read_at IS NULL` — fast unread count (`DashboardDTO.unreadNotifications`, `NotificationBell`) and `readAt ISNULL` inbox filtering.
- **Immutability Trigger (`protect_notification_immutability`):**
  - Attached `BEFORE UPDATE OR DELETE ON public.notifications FOR EACH ROW`.
  - Rejects `DELETE`.
  - Rejects `UPDATE` if `(to_jsonb(NEW) - 'read_at') IS DISTINCT FROM (to_jsonb(OLD) - 'read_at')`, or if `OLD.read_at IS NOT NULL AND NEW.read_at IS DISTINCT FROM OLD.read_at` (cannot un-read or alter an established `read_at`), raising `ERRCODE = '23514'`.
  - Idempotent `UPDATE ... SET read_at = COALESCE(read_at, now())` leaves `OLD.read_at` unchanged when already set.

### 1.2 `public.scheduled_job_events`

| Column | Type | Constraints / Default |
| --- | --- | --- |
| `id` | `uuid` | `PRIMARY KEY` |
| `logical_event_key` | `text` | `NOT NULL UNIQUE` |
| `event_type` | `text` | `NOT NULL CHECK (event_type IN ('TASK_OVERDUE_REMINDER', 'TASK_ESCALATED'))` |
| `task_id` | `uuid` | `NOT NULL REFERENCES public.approval_slots(id)` |
| `recipient_id` | `uuid` | `NOT NULL REFERENCES public.users(id)` |
| `due_at` | `timestamptz` | `NOT NULL` |
| `processed_at` | `timestamptz` | `NOT NULL DEFAULT now()` |

- **Purpose:** Durable audit & idempotency ledger for scheduled SLA reminder and escalation dispatches (`DB-14`, `CX-13`).
- **Indexes:**
  - `scheduled_job_events_task_type_idx` on `(task_id, event_type)`.
  - `scheduled_job_events_processed_idx` on `(processed_at)`.
- **Immutability Trigger (`protect_scheduled_job_event_immutability` / `immutable_scheduled_job_event`):**
  - Attached `BEFORE UPDATE OR DELETE ON public.scheduled_job_events FOR EACH ROW` (`0023_notifications-immutability-and-sla-backfill.sql`).
  - Unconditionally rejects any `UPDATE` or `DELETE` by raising `'Scheduled job events are immutable'` with `ERRCODE = '23514'` (`check_violation`), prohibiting modification or deletion of recorded scheduler events.

---

## 2. Canonical Event Kinds & Deduplication Keys (Approved Decision B01)

All notification producers emit one of the 8 approved **B01** `kind` values with a deterministic `logical_event_key`:

| `kind` | Producer | Recipient(s) | Deterministic `logical_event_key` |
| --- | --- | --- | --- |
| `TASK_ASSIGNED` | `RequestRepository.Submit`, `DecisionRepository.Save` (stage-2 activation) | Newly `ACTIONABLE` slot `reviewer_id` | `task-assigned:${slotId}:stage-${stageNumber}:cycle-${cycleId}` |
| `TASK_REASSIGNED` | `AssignmentRepository.Reassign` (PR #98 B04 integrated) | New `ACTIONABLE` slot `reviewer_id`; `WAITING` replacements are notified on activation | `task-reassigned:${slotId}:v${newVersion}` |
| `REQUEST_APPROVED` | `DecisionRepository.Save` | Request owner (`requests.requester_id`) | `request-terminal:${cycleId}:APPROVED` |
| `REQUEST_REJECTED` | `DecisionRepository.Save` | Request owner (`requests.requester_id`) | `request-terminal:${cycleId}:REJECTED` |
| `REQUEST_RETURNED` | `DecisionRepository.Save` | Request owner (`requests.requester_id`) | `request-terminal:${cycleId}:RETURNED` |
| `REQUEST_WITHDRAWN` | `RequestRepository.Withdraw` | Deduplicated assigned `ACTIONABLE`/`WAITING` slot reviewers in active cycle, excluding requester | `request-withdrawn:${cycleId}` |
| `TASK_OVERDUE_REMINDER` | `SlaRepository` / `SlaService` | Current `ACTIONABLE` slot `reviewer_id` and active non-expired delegates | `sla-reminder:${slotId}:${dueAtIso}:v${slotVersion}:${recipientId}` |
| `TASK_ESCALATED` | `SlaRepository` / `SlaService` | All active `ADMINISTRATOR` users | `sla-escalated:${slotId}:${dueAtIso}:${adminId}` |

- Note on `TASK_OVERDUE_REMINDER` / `TASK_ESCALATED`: `dueAtIso` is the slot's canonical UTC ISO timestamp (`due_at.toISOString()`). Because `due_at` never resets on reassignment or delegation (`BR-063`), a reassigned overdue slot does not re-spam administrators who already received escalation for `(slotId, dueAtIso, adminId)`, while a newly assigned reviewer (`v${slotVersion}`) who has not yet received a reminder for `(slotId, dueAtIso, slotVersion, recipientId)` receives one deduplicated reminder (`OPS-03`).

---

## 3. Legacy Deadline Backfill & No-Historical-Flooding Policy (Approved Decision B02)

1. **Legacy `due_at` Backfill in `0023_notifications-immutability-and-sla-backfill.sql`:**
   - An existing `approval_slots` row with `status = 'ACTIONABLE'` and `due_at IS NULL` in an active `PENDING` cycle (`approval_cycles.is_active = true`, `approval_stages.status = 'ACTIVE'`, `requests.status = 'PENDING'`) receives a Bangkok business-time `due_at` only when `approval_stages.activated_at IS NOT NULL`. The migration calls `public.bangkok_business_due_at(approval_stages.activated_at, approval_stages.sla_business_minutes)` without a fabricated activation time or SLA default.
   - Active records without reliable `activated_at` remain unresolved with `due_at IS NULL`; the migration reports their count with a PostgreSQL notice for operator investigation.
   - `WAITING` stage-2 slots remain `due_at IS NULL` until stage-2 activation (`BR-063`).
   - Terminal/cancelled slots (`APPROVED`, `REJECTED`, `RETURNED`, `CANCELLED`) are left untouched.
2. **No-Historical-Flooding Policy:**
   - Migrations `0022` / `0023` do **not** backfill `notifications` rows for historical submissions, decisions, withdrawals, or past completed cycles.
   - Only live workflow mutations after Issue #15 deployment emit synchronous notifications, and only active `PENDING` cycles with `ACTIONABLE` slots past `due_at` enter future scheduled SLA processing (bounded by `batchSize`).

---

## 4. Least-Privilege Runtime DB Grants & Ownership

### 4.1 `deploy/runtime-grants.sql`

Grant `approval_runtime` only the minimum privileges required:

- `GRANT SELECT, INSERT ON TABLE public.notifications TO approval_runtime;`
- `GRANT UPDATE (read_at) ON TABLE public.notifications TO approval_runtime;`
- `GRANT SELECT, INSERT ON TABLE public.scheduled_job_events TO approval_runtime;`
- Update existing `approval_slots` column grant to permit setting `due_at` on stage-2 activation:
  - `GRANT UPDATE (status, version, due_at) ON public.approval_slots TO approval_runtime;`
- `approval_runtime` receives **no** `DELETE` privilege on `notifications` or `scheduled_job_events`, and **no** `UPDATE` privilege on immutable columns (`recipient_id`, `logical_event_key`, `kind`, `title`, `message`, `request_id`, `task_id`, `created_at`).

### 4.2 `deploy/migrator-ownership.sql`

Transfer ownership to `approval_migrator` for:

- `TABLE public.notifications`
- `TABLE public.scheduled_job_events`
- `FUNCTION public.protect_notification_immutability()`
- `FUNCTION public.protect_scheduled_job_event_immutability()`
- `FUNCTION public.bangkok_business_due_at(timestamptz, integer)`
