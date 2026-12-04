# Acceptance Criteria — Issue #15: Notifications, SLA & Admin Escalation

**Status:** Integrated with PR #98 (`b4ceadb`); audit B02 withdrawal audience approved by owner, with verification tracked separately\
**Features:** `O03` In-app Notifications (`FR-043`), `O11` Approval Deadlines / SLA (`FR-047`), `O12` Escalation & Reminders (`FR-048`)\
**Authorities:** [Product Specifications](../../specs/specifications.md), [API Specs](../../specs/api-specs.md) (`v1.0.1`), [UI Specs](../../specs/ui-specs.md), [Test Spec](../../specs/test.md)

---

## 1. Approved Architecture & Scope Decisions (B01–B05)

| Decision ID | Status | Binding Decision |
| --- | --- | --- |
| **B01** | **Approved** | Canonical 8 notification `kind` values (`TASK_ASSIGNED`, `TASK_REASSIGNED`, `REQUEST_APPROVED`, `REQUEST_REJECTED`, `REQUEST_RETURNED`, `REQUEST_WITHDRAWN`, `TASK_OVERDUE_REMINDER`, `TASK_ESCALATED`) with deterministic `logical_event_key` deduplication (`UNIQUE(recipient_id, logical_event_key)`). |
| **B02** | **Approved** | Migrations `0022_notifications-and-scheduled-job-events.sql` & `0023_notifications-immutability-and-sla-backfill.sql` backfill `due_at` for legacy `ACTIONABLE` slots in active `PENDING` cycles where `due_at IS NULL` and reliable stage `activated_at` exists. Missing activation evidence remains unresolved and is reported; `WAITING` and terminal slots stay untouched. No-historical-flooding policy prohibits retroactive notification creation for past/terminal cycles. |
| **B03** | **Approved** | `POST /internal/jobs/sla-process` is mounted outside `/api/v1` and protected strictly by Google OIDC ID token verification (signature via Google JWKS, `iss`, exact `aud` matching `SLA_JOB_OIDC_AUDIENCE`, dedicated service-account `email` matching `SLA_JOB_SERVICE_ACCOUNT_EMAIL`, `exp`/`nbf`); rejects user JWTs and forged caller headers. |
| **B04** | **Integrated (`b4ceadb`)** | PR #98 (`feature/14-reviewer-reassignment-delegation-bulk`, `b4ceadb`) has been merged from `origin/sprint-3-staging`: `AssignmentRepository.Reassign` emits synchronous `TASK_REASSIGNED` notifications, `AssignmentRepository.AdminSearch` receives injected `now` clock, `SlaRepository` includes active non-expired delegates in reminder recipients, and `EscalationsPage.tsx` highlights `?taskId` escalation links. |
| **B05** | **Approved** | `POST /api/v1/notifications/search` enforces a strict allowlist: `readAt` (`ISNULL`, `ISNOTNULL`), `createdAt` (`GREATER`, `LESSER`, `GREATEROREQUAL`, `LESSEROREQUAL`), `kind` (`EQUAL`), default sort `createdAt desc, id asc` (`createdAt asc|desc` only), and bounded pagination (`pageNumber=1`, `pageSize=20`, max `100`). |

---

## 2. Parent Frozen Acceptance Criteria

**Audit B02 resolved (2026-12-03):** the owner approved notifying both currently assigned `ACTIONABLE` and `WAITING` reviewers in the active cycle on withdrawal. Recipients are deduplicated, the requester and terminal/decided slots are excluded, and verification is tracked separately. This is separate from approved migration decision B02 above.

**Review D01 resolved (2026-12-03):** the owner approved preserving assignment-versioned overdue reminder identity (`sla-reminder:${slotId}:${dueAtIso}:v${slotVersion}:${recipientId}`) while keeping administrator escalation deduplicated without slot version (`sla-escalated:${slotId}:${dueAtIso}:${adminId}`). Returning an overdue slot `A -> B -> A` creates one reminder per assignment version while preserving `dueAt` and emitting no duplicate administrator escalation.

- **AC-043 (`O03`, `FR-043`):** Assignment and status changes generate deduplicated persisted in-app notifications; users see only their own notifications and read/unread states.
- **AC-047 (`O11`, `FR-047`):** An approval task due across an evening or weekend accrues only Monday–Friday 09:00–17:00 Asia/Bangkok business time.
- **AC-048 (`O12`, `FR-048`):** Repeated scheduler runs do not duplicate reminders or escalations; an overdue task notifies administrators but is not automatically reassigned.
- **UI-AC-18 (`UI-08`):** Header notification bell and inbox share own scoped data; polling pauses/revalidates appropriately, and updates cannot leak across logout or account switch.
- **UI-AC-19 (`UI-12`):** Administrator escalation queue uses only the minimal v1.0.1 projection; filter/search/reassign works without request-content access, and stale assignments show safe conflict feedback.
- **S-11 / S-12:** Bangkok business time, retry-safe escalation without auto-reassignment, and zero cross-user inbox disclosure.

---

## 3. Detailed Acceptance Criteria (`N-01..N-08`, `S-01..S-06`, `E-01..E-08`)

### 3.1 In-App Notifications (`N-01`–`N-08`)

| ID | Parent Ref | Required Assertion | Primary Evidence |
| --- | --- | --- | --- |
| `N-01` | `AC-043`, B01 | Submitting/resubmitting a request and activating stage 2 synchronously persist `TASK_ASSIGNED` notifications inside the same DB transaction for `ACTIONABLE` reviewers only (`WAITING` stage-2 reviewers are not notified early). | `FT-043`, `DB-14` |
| `N-02` | `AC-043`, B01 | Terminal request outcomes (`APPROVED`, `REJECTED`, `RETURNED`) notify the request owner once; `WITHDRAWN` notifies active/waiting cycle reviewers once; `REASSIGN` (post-PR #98 B04) notifies the new reviewer once. Transaction rollback leaves zero orphan notifications. | `FT-043`, `DB-11` |
| `N-03` | `AC-043`, B05 | `POST /api/v1/notifications/search` returns only the authenticated recipient's notifications (`200 Notification[]` + `X-Pagination` + `Cache-Control: no-store`), honors B05 allowlist (`readAt`, `createdAt`, `kind`), default `createdAt desc, id asc`, and rejects unallowlisted fields/sorts/bounds with `422`. | `EP-070`, `API-04`, `SEC-10` |
| `N-04` | `AC-043` | `PATCH /api/v1/notifications/:id/read` is idempotent (`COALESCE(read_at, now())`), preserves initial `readAt` on repeat calls, and returns indistinguishable `404 NOT_FOUND` for missing, malformed, or foreign-recipient IDs. | `EP-071`, `SEC-10` |
| `N-05` | `AC-043` | `POST /api/v1/notifications/mark-all-read` updates only unread rows belonging to the authenticated caller and returns accurate `200 { updatedCount }`. | `EP-072`, `DB-11` |
| `N-06` | `AC-043` | `GET /api/v1/dashboard` returns accurate `unreadNotifications` count scoped to the authenticated caller across all role variants. | `EP-070`, `FT-043` |
| `N-07` | `AC-043`, `DB-11` | Database trigger `protect_notification_immutability` blocks `DELETE` and any `UPDATE` outside initial `read_at` transition; `approval_runtime` holds `SELECT, INSERT, UPDATE(read_at)` only. | `DB-11`, `MIG-02` |
| `N-08` | `UI-AC-18` | Shared `NotificationProvider`, `NotificationBell` (45s visible polling, pause on hidden, refresh on visibility return, `X-Pagination.totalCount` badge), and `/notifications` inbox stay synchronized, resist poll-vs-mutation races, and clear completely on logout/account switch. Automatic out-of-range page correction runs only while navigation is idle and resumes if a pending navigation is cancelled. | `UI-17`, `INBOX-NAV-01`–`05`, `E2E-15` |

### 3.2 Approval Deadlines & Scheduled SLA Processor (`S-01`–`S-06`)

| ID | Parent Ref | Required Assertion | Primary Evidence |
| --- | --- | --- | --- |
| `S-01` | `AC-047`, `BR-062` | `BusinessClock.businessDueAt` counts only Monday–Friday 09:00–17:00 `Asia/Bangkok` with no holiday calendar; e.g., Friday 16:00 + 120 minutes resolves to Monday 10:00 Bangkok (`03:00Z`). | `UT-09`, `FT-047`, `OPS-01` |
| `S-02` | `AC-047`, `BR-063` | Stage 1 receives `due_at` at submission; stage 2 stays `due_at = null` while `WAITING` and starts its SLA clock only upon stage-1 `ALL` completion (`approval_runtime` granted `approval_slots.due_at` update). Reassignment/delegation never resets `due_at`. | `CX-06`, `OPS-02`, `OPS-03` |
| `S-03` | `AC-048`, `BR-064`, B02 | Terminal (`APPROVED`, `REJECTED`, `WITHDRAWN`, `RETURNED`) or `CANCELLED` tasks never trigger pending overdue reminders; migration `0023_notifications-immutability-and-sla-backfill.sql` backfills legacy `ACTIONABLE` slots with null `due_at` without flooding historical/terminal cycles. | `FT-048`, `MIG-01`, `MIG-02` |
| `S-04` | `AC-048`, `BR-065` | `POST /internal/jobs/sla-process` and `npm run sla:process` process overdue slots independently of browser timers or API restarts in bounded batches (`default 100, max 500`) under strict `request -> cycle -> stage -> slot` lock ordering. | `DB-14`, `OPS-04` |
| `S-05` | `AC-048`, `DB-14` | Repeated or concurrent `sla-process` invocations produce at most one `TASK_OVERDUE_REMINDER` per `(slot, assignee, dueAt, slotVersion)` (reassignment `A -> B -> A` emits one reminder per distinct assignment version while preserving `dueAt`) and one `TASK_ESCALATED` per `(slot, admin, dueAt)` (unversioned across reassignments) via `scheduled_job_events` + `notifications` unique constraints. | `CX-13`, `DB-14`, `OPS-03`, `OPS-04` |
| `S-06` | `AC-048`, B03 | `POST /internal/jobs/sla-process` accepts only verified Google OIDC tokens with exact `aud` and dedicated service-account `email`; user Bearer JWTs, missing tokens, and spoofed caller headers are denied (`401`/`403`). | `SEC-15` |

### 3.3 Admin Escalation & UI Integration (`E-01`–`E-08`)

| ID | Parent Ref | Required Assertion | Primary Evidence |
| --- | --- | --- | --- |
| `E-01` | `AC-048`, `BR-066` | Overdue escalation emits `TASK_ESCALATED` notifications to active `ADMINISTRATOR` users without modifying slot assignee, slot version, or task/request decision state. | `FT-048`, `OPS-04`, `E2E-11` |
| `E-02` | `UI-AC-18` | `TASK_ESCALATED` inbox items navigate strictly to `/admin/escalations?taskId=<taskId>` (never to `/requests/:id`), while reviewer task notifications route to `/reviews/:taskId`, requester outcome notifications route to `/requests/:requestId`, and `REQUEST_WITHDRAWN` notifications remain readable and markable without a destination link. Pending destination navigation is not replaced by inbox pagination correction. | `UI-17`, `INBOX-NAV-01`–`05`, `SEC-12` |
| `E-03` | `UI-AC-19`, B04 | `POST /api/v1/admin/approval-tasks/search` (coordinated with PR #98) is restricted to `ADMINISTRATOR` (`403` for Requester/Reviewer), defaults to overdue `ACTIONABLE` tasks in active `PENDING` cycles, and allows filtering `WAITING` without classifying `WAITING` as overdue. | `EP-044`, `API-11`, `SEC-12` |
| `E-04` | `UI-AC-19`, B04 | `AdminApprovalTaskSummary` exposes only minimal routing metadata (`id`, `requestId`, `requestNumber`, `stageNumber`, `status`, `assignedReviewer`, `dueAt`, `overdue`, `version`, `createdAt`, `updatedAt`) with zero title, form body, attachments, or comments. | `SEC-12`, `API-11` |
| `E-05` | `UI-AC-19`, B04 | `/admin/escalations` revalidates the exact notification task UUID across authorized search pages on open, Back/Forward, reload, filter changes and refresh. It relocates a task that moves, highlights its current matching row, reports unavailable or resolved targets when the filtered scan is exhausted, and offers Retry on API failure or repeated movement. Navigation and session changes cancel stale scans, including pending router loading and submitting states before the destination commits. Explicit navigation takes priority over automatic locator replacements; late success or failure cannot update results, errors or the URL. When navigation settles back on the escalation page, verification restarts against its current URL; navigating elsewhere does not restart it. Automatic replacement still revalidates the exact UUID and preserves the two-correction limit. The queue displays overdue indicators, Bangkok timestamps, empty/loading/error states, and hands off `id` + `version` to `POST /api/v1/approval-tasks/:id/reassign` with required reason and `Idempotency-Key`, refreshing the list on success. | `UI-15`, `E2E-11` |
| `E-06` | `UI-AC-19`, B04 | Concurrent decision or reassignment against `/admin/escalations` returns `409` stale conflict feedback and refreshes authoritative state without partial reassignment or `due_at` reset. | `CX-06`, `UI-15`, `OPS-03` |
| `E-07` | `UI-AC-18` | `/notifications` and `NotificationBell` use one shared persistent Thai/English preference (explicit choice overrides browser detection) for all eight canonical notification titles/messages, labels, Bangkok timestamps and accessibility labels; preserve unknown historical copy; support light/dark themes without color-only state cues, keyboard navigation, responsive desktop/mobile layouts, and reduced motion. | `UI-17` |
| `E-08` | B03, B04 | `deploy/proxy.ts` forwards only the exact `/internal/jobs/sla-process` path (alongside `/api`, `/api/*`, and `/health`) to the internal API port; Cloud Scheduler runbook and `npm run sla:process` are documented and verified before `main` release. | `OPS-04`, [Scheduler Runbook](scheduler-runbook.md) |
