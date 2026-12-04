# Software Design Specification — Issue #15: Notifications, SLA & Admin Escalation

**Status:** Implemented & integrated with PR #98 (`b4ceadb`)\
**Scope:** Issue #15 — `O03` In-app Notifications (`FR-043`, `AC-043`), `O11` Approval Deadlines / SLA (`FR-047`, `AC-047`), and `O12` Escalation & Reminders (`FR-048`, `AC-048`)\
**Authorities:** [Product Specifications](../../specs/specifications.md) (`FR-043`, `FR-047`, `FR-048`, `BR-062`–`BR-067`), [API Specs](../../specs/api-specs.md) (`v1.0.1` §§3, 5.8, 6.5.1, 6.7, 6.8, 6.9), [UI Specs](../../specs/ui-specs.md) (§§11.6, 12.1, `UI-08`, `UI-12`, `UI-AC-18`, `UI-AC-19`), [System SDS](../../specs/system-sds.md), [Test Spec](../../specs/test.md), and [Filter & Search Guideline](../../specs/generics/filter-search-guideline.md)\
**Deliverables:** [API Contract](api-contract.md) | [Data Contract](data-contract.md) | [UI Contract](ui-contract.md) | [Acceptance Criteria](acceptance-criteria.md) | [STS](sts.md) | [DoD](dod.md) | [Scheduler Runbook](scheduler-runbook.md)

---

## 1. Baseline & Migration Numbering

- **Existing Schema Baseline:** Includes all migrations through `0021_parallel_bloodstorm.sql` (including PR #98 at `b4ceadb` and PR #99 at `03d5eab`) under `apps/api/src/Infrastructures/Database/migrations/`.
- **Issue #15 Migrations:** Schema table additions, indexes, and constraints are delivered in **`0022_notifications-and-scheduled-job-events.sql`**, and the immutability triggers (`protect_notification_immutability`, `protect_scheduled_job_event_immutability`) plus B02 Bangkok `due_at` backfill function/backfill are delivered in **`0023_notifications-immutability-and-sla-backfill.sql`**. Existing migrations `0000`–`0021` remain unmodified.
- **Already-Delivered Foundations:**
  - `apps/api/src/Domains/Sla/BusinessClock.ts` provides `businessDueAt(start, minutes)` and `isTaskOverdue(status, dueAt, now)` for the frozen `Asia/Bangkok` Monday–Friday 09:00–17:00 business calendar (`BR-062`).
  - `RequestRepository.Submit` initializes stage-1 `approval_slots.due_at`, and `DecisionRepository.Save` activates stage-2 `approval_slots.due_at` upon stage-1 completion (`BR-063`).

---

## 2. Clean Architecture Boundaries (`apps/api`)

Dependency direction remains strictly **Presentation → Application → Domain**, with **Infrastructure implementing inner-layer ports**.

| Layer | Target Modules | Responsibilities | Boundary Constraints |
| --- | --- | --- | --- |
| **Domain** | `Domains/Notifications/` (`NotificationRules.ts`, `Ports.ts`), `Domains/Sla/` (`BusinessClock.ts`, `Ports.ts`, `SlaRules.ts`) | Canonical `NotificationKind` enum (B01), deterministic `logicalEventKey` builders, `NotificationError`, Bangkok business-clock math, overdue eligibility predicates, repository & unit-of-work interfaces (`INotificationRepository`, `INotificationUnitOfWork`, `ISlaRepository`, `ISlaUnitOfWork`, `ISchedulerIdentityVerifier`). | Zero imports from Elysia, Drizzle, HTTP, or `postgres`. |
| **Application** | `Applications/Notifications/` (`NotificationService.ts`), `Applications/Sla/` (`SlaService.ts`) | `NotificationService` (`Search`, `MarkRead`, `MarkAllRead`); `SlaService` (`ProcessDue`) orchestrating bounded due-slot evaluation, idempotent reminder/escalation emission, and structured metrics (`processedCount`, `reminderCount`, `escalationCount`). | Orchestrates through domain ports and UoWs only; no raw SQL or HTTP status codes. |
| **Infrastructure** | `Infrastructures/Database/schema.ts`, `migrations/0022_notifications-and-scheduled-job-events.sql`, `migrations/0023_notifications-immutability-and-sla-backfill.sql`, `Repositories/NotificationRepository.ts`, `Repositories/NotificationEventWriter.ts`, `Repositories/SlaRepository.ts`, `Repositories/RequestRepository.ts`, `Repositories/DecisionRepository.ts`, `Repositories/AssignmentRepository.ts`, `Repositories/ReportingRepository.ts`, `Infrastructures/Security/SchedulerIdentityVerifier.ts` | Drizzle table definitions & `0022`/`0023` migrations; allowlisted `NotificationRepository` search/read mutations; `SlaRepository` / `SlaUnitOfWork` lock-ordered batch processor (including active delegate reminders); synchronous workflow notification writes in `RequestRepository`, `DecisionRepository`, and `AssignmentRepository.Reassign`; `AssignmentRepository.AdminSearch` with injected `now` clock; `unreadNotifications` query in `ReportingRepository.Dashboard`; Google OIDC ID token verifier using `jose` JWKS verification. | No business authorization logic skipped; query filtering strictly allowlisted. |
| **Presentation** | `Presentations/Routes/NotificationRoutes.ts`, `Presentations/Routes/SlaJobRoutes.ts`, `Presentations/Guards/machineAuthentication.ts`, `Presentations/createApplication.ts`, `apps/api/scripts/process-sla.ts`, `deploy/proxy.ts` | `/api/v1/notifications/*` Bearer-authenticated routes with `Cache-Control: no-store` and `X-Pagination`; `POST /internal/jobs/sla-process` mounted outside `/api/v1` with OIDC-only guard; CLI runner `npm run sla:process`; exact-path proxy forwarding for `/internal/jobs/sla-process` to API port. | Thin controllers; Zod request/response validation from `@workflow/contracts`. |

---

## 3. Synchronous Workflow Notifications vs. Scheduled SLA Processing

### 3.1 Synchronous Transactional Workflow Persistence

Workflow transitions persist in-app notifications **inside the same PostgreSQL transaction** as the business state mutation, `request_audit_events`, and `request_outbox_events`:

1. **First Submit / Resubmit (`RequestRepository.Submit`):** Emits `TASK_ASSIGNED` for every `ACTIONABLE` stage-1 slot reviewer (never for `WAITING` stage-2 reviewers).
2. **Stage-2 Activation (`DecisionRepository.Save`):** When stage-1 `ALL` slots complete and stage 2 transitions from `WAITING` to `ACTIVE`, computes stage-2 `due_at` and emits `TASK_ASSIGNED` for every newly `ACTIONABLE` stage-2 slot reviewer.
3. **Terminal Request Outcomes (`DecisionRepository.Save`, `RequestRepository.Withdraw`):**
   - Final approval (`REQUEST_APPROVED`), rejection (`REQUEST_REJECTED`), and return (`REQUEST_RETURNED`) emit one notification to the request owner (`requests.requester_id`).
   - Request withdrawal (`REQUEST_WITHDRAWN`) emits one notification per distinct currently assigned `ACTIONABLE`/`WAITING` reviewer on the cancelled active cycle (`requests.requester_id` is not notified of their own withdrawal).
4. **Administrator Reassignment (`AssignmentRepository.Reassign`):** Integrated with PR #98 (`b4ceadb`), `AssignmentRepository.Reassign` emits `TASK_REASSIGNED` for the new reviewer only when the slot is `ACTIONABLE` (`task-reassigned:${slotId}:v${newVersion}` to `newReviewerId`). A future `WAITING` slot emits no reassignment notification; activation later emits its normal `TASK_ASSIGNED` notice to the replacement.

Every synchronous insert uses `ON CONFLICT (recipient_id, logical_event_key) DO NOTHING`. If any step in the transaction fails, the notification insert rolls back atomically with the request/decision/assignment state (`DB-05`, `AC-043`).

### 3.2 Scheduled Asynchronous SLA Processing

Browser timers or in-process `setInterval` timers are never trusted for SLA enforcement (`BR-065`). Instead:

- In GCP production, Cloud Scheduler triggers `POST /internal/jobs/sla-process` every 1 minute using a dedicated OIDC service account (see [Scheduler Runbook](scheduler-runbook.md)).
- Locally or in Cloud Run job drills, `npm run sla:process` invokes the exact same `SlaService.ProcessDue` application service.
- Each run claims/evaluates up to `batchSize` (default `100`, max `500`) overdue `ACTIONABLE` slots in active `PENDING` cycles where `due_at IS NOT NULL AND due_at <= now`:
  1. Re-verifies under transaction lock that the request is `PENDING`, the cycle is active (`approval_cycles.is_active = true` and `requests.current_cycle_id = cycle.id`), the stage is `ACTIVE`, and the slot is `ACTIONABLE` (`BR-064`).
  2. Resolves reminder recipients: the current eligible `approval_slots.reviewer_id` plus active non-revoked, non-expired `REVIEWER` delegates from `reviewer_delegations` (`starts_at <= now < ends_at`, `task_ids IS NULL OR slot_id = ANY(task_ids)`, excluding `requests.requester_id`). Delegates qualify only while the original grantor is an active `REVIEWER` distinct from the requester. Candidate selection and locked revalidation enforce the same rule; administrator escalation remains independent.
  3. Resolves escalation recipients: all active users holding the `ADMINISTRATOR` role (`users.is_active = true` and `user_roles.role_code = 'ADMINISTRATOR'`).
  4. Inserts deduplicated rows into `scheduled_job_events` (`ON CONFLICT (logical_event_key) DO NOTHING`) and matching `TASK_OVERDUE_REMINDER` / `TASK_ESCALATED` rows into `notifications` (`ON CONFLICT (recipient_id, logical_event_key) DO NOTHING`).
  5. Returns `{ processedCount, reminderCount, escalationCount }` where `reminderCount` and `escalationCount` count **newly inserted** notifications/events (retries yield `0` duplicates).
- Escalation strictly **notifies** administrators and **never** auto-reassigns or auto-decides tasks (`BR-066`).

---

## 4. Lock Ordering & Concurrency Safety

To prevent deadlocks with `RequestRepository` (`Submit`, `Withdraw`), `DecisionRepository` (`Lock`, `Save`), and `AssignmentRepository` (`Lock`, `Reassign`), the SLA job and workflow operations strictly follow the global lock hierarchy:

```text
requests (FOR UPDATE)
  -> approval_cycles (FOR UPDATE)
    -> approval_stages (FOR UPDATE, ordered by stage_number ASC)
      -> approval_slots (FOR UPDATE, ordered by id ASC)
        -> scheduled_job_events / notifications (INSERT ... ON CONFLICT DO NOTHING)
```

- **Candidate Discovery vs. Locking:** `SlaUnitOfWork.SelectOverdueCandidates` selects overdue candidate `slot_id` / `request_id` pairs outside the lock, and within each slot's transaction `SlaRepository.LockSlot` locks `requests -> approval_cycles -> approval_stages -> approval_slots` (`FOR UPDATE`), then `ClaimAndRecordNotification` inserts `scheduled_job_events`, `notifications`, and `request_outbox_events` with `ON CONFLICT DO NOTHING`.
- **Re-validation After Lock:** If a concurrent `APPROVE`, `REJECT`, `RETURN`, `WITHDRAW`, or `REASSIGN` committed before the SLA transaction acquired the lock, the re-checked slot status (`!== 'ACTIONABLE'`), cycle state (`!is_active`), or current `reviewer_id` governs; terminal/cancelled slots receive zero reminders (`BR-064`), and reassigned slots honor the new assignee while preserving `due_at` (`BR-063`, `OPS-03`).

---

## 5. PR #98 Integration Boundary (Approved Decision B04)

Per **Approved Decision B04**, PR #98 (`feature/14-reviewer-reassignment-delegation-bulk`, `b4ceadb`) has been merged from `origin/sprint-3-staging` and integrated with Issue #15:

| Scope | Integration Status | Details |
| --- | --- | --- |
| **Core Notifications & SLA Components** | **Implemented** | `@workflow/contracts` notification schemas + `DashboardDTO.unreadNotifications`; migrations `0022_notifications-and-scheduled-job-events.sql` & `0023_notifications-immutability-and-sla-backfill.sql`; `deploy/runtime-grants.sql` (including `approval_slots.due_at`) & `deploy/migrator-ownership.sql`; `deploy/proxy.ts` exact `/internal/jobs/sla-process` route forwarding; synchronous notifications in `RequestRepository` & `DecisionRepository`; `NotificationRoutes`, `SlaJobRoutes` (OIDC B03), `SlaService`, `npm run sla:process`, `ReportingRepository.Dashboard`; frontend `NotificationProvider`, `NotificationBell`, `/notifications` inbox, navigation & EN/TH + light/dark support. |
| **PR #98 Coordinated Components (Integrated at `b4ceadb`)** | **Integrated** | `AssignmentRepository.Reassign` emits synchronous `TASK_REASSIGNED` notifications; `AssignmentRepository.AdminSearch` receives injected `now` clock from composition root (`apps/api/src/index.ts`); `SlaRepository` includes active non-expired `reviewer_delegations` in overdue reminder recipients; `EscalationsPage.tsx` highlights `?taskId=...` links from `TASK_ESCALATED` notifications without leaking confidential request payloads; `e2e/notifications-sla-escalation.spec.ts` exercises `E2E-11` and `E2E-15`. |

## PR #100 remediation boundaries

Withdrawal notifications are informational and have no request-detail destination; backend request access rules are unchanged. Escalation navigation uses the existing authorized minimal admin search. The client validates the complete URL with `buildAdminTaskQuery()`, requests the hinted page, and checks for a case-insensitive exact UUID match. It scans remaining pages in order, starting at page one and skipping the hinted page, with the same filters, sort and page size. The scan stops on a match, exhaustion, the supported page limit or cancellation. An exhausted search presents an unavailable or resolved state. A failed request presents the collection error and Retry.

When the match is on another page, the router replaces the current history entry and independently checks the UUID on the corrected page. At most two corrections are allowed in a navigation or refresh operation. More movement surfaces a retryable queue-change error. User navigation, including Back/Forward, reload, explicit refresh and session changes, starts a new correction budget. The result key uses session generation, URL, refresh counter and navigation identity. Abort and session-generation checks prevent obsolete work from populating the collection. Manual pagination clears task focus. Successful reassignment refreshes the authoritative row, including its assignee and version, with the existing deadline.

The shared reactive Thai/English preference and persistent shell selector drive notification controls, canonical content, timestamps and accessible labels. Stable English server snapshots preserve hydration. Existing records remain immutable, and custom historical content retains its original text.

Mark-all preserves cached server data until authoritative reconciliation and never fabricates read timestamps. Scheduler identity failures use `Domains/Sla/SchedulerIdentityError.ts`; Presentation maps invalid, disallowed and unavailable identities to the existing 401, 403 and 503 responses.
