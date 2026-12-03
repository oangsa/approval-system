# Definition of Done — Issue #15: Notifications, SLA & Admin Escalation

**Status:** PR #98 (`b4ceadb`) integrated; audit remediation and verification tracked in [verification.md](verification.md) and [STS](sts.md)\
**Authorities:** [SDS](sds.md), [API Contract](api-contract.md), [Data Contract](data-contract.md), [UI Contract](ui-contract.md), [Acceptance Criteria](acceptance-criteria.md), [STS](sts.md), [Scheduler Runbook](scheduler-runbook.md)

---

## Checklist

- [x] **Phase 0 Specifications Locked:** `sds.md`, `api-contract.md`, `data-contract.md`, `ui-contract.md`, `acceptance-criteria.md`, `sts.md`, `dod.md`, and `scheduler-runbook.md` drafted and synchronized with frozen specs, approved decisions B01–B05, and PR #98 integration (`b4ceadb`).
- [x] **Shared Contracts (`packages/contracts`):** `notifications.ts` (`NotificationKind`, `Notification`, `notificationSearchSchema`, `markAllReadResultSchema`, `slaProcessRequestSchema`, `slaProcessResultSchema`), `dashboard.ts` (`unreadNotifications`), and contract unit tests implemented.
- [x] **Database & Privileges (`0022` / `0023` & `deploy/`):** Drizzle schema updated; migrations `0022_notifications-and-scheduled-job-events.sql` and `0023_notifications-immutability-and-sla-backfill.sql` created (`notifications`, `scheduled_job_events`, partial & pagination indexes, `protect_notification_immutability` & `protect_scheduled_job_event_immutability` triggers, B02 legacy `due_at` backfill with zero historical notification flooding); `0000`–`0021` untouched; `deploy/runtime-grants.sql` (including `approval_slots.due_at`) and `deploy/migrator-ownership.sql` updated.
- [x] **Backend Implementation (`apps/api`):**
  - Clean Architecture boundaries (`Domains`, `Applications`, `Infrastructures`, `Presentations`) preserved.
  - Synchronous transactional notifications wired in `RequestRepository` (`Submit`, `Withdraw`), `DecisionRepository` (`Save`), and `AssignmentRepository` (`Reassign`).
  - `NotificationService` & `NotificationRoutes` (`POST /api/v1/notifications/search`, `PATCH /api/v1/notifications/:id/read`, `POST /api/v1/notifications/mark-all-read`, CORS, `Cache-Control: no-store`).
  - `ReportingRepository.Dashboard` populates `unreadNotifications`.
  - `SlaService`, `SlaRepository` / `SlaUnitOfWork` (lock-ordered `request -> cycle -> stage -> slot`, active delegate reminders), `SlaJobRoutes` (`POST /internal/jobs/sla-process` outside `/api/v1`), `SchedulerIdentityVerifier` (B03), and `npm run sla:process` CLI script implemented.
  - `deploy/proxy.ts` forwards the exact `/internal/jobs/sla-process` path to `apiPort` with test coverage.
- [x] **Frontend Implementation (`apps/web`):**
  - `NotificationProvider` mounted inside `ProtectedLayout`, keyed by session `generation`, with `mutationEpoch` + `AbortController` race/logout protection.
  - `NotificationBell` in `AppShell` header (45s visible polling, pause when hidden, immediate refresh on visibility return, `X-Pagination.totalCount` badge).
  - `/notifications` page (All/Unread toggle, Mark all read, per-item mark read, `Asia/Bangkok` timestamps, safe routing links with `TASK_ESCALATED` -> `/admin/escalations?taskId=...`, skeleton/empty/error states, EN/TH localization, dark/light themes, keyboard/responsive/reduced-motion compliance).
- [x] **PR #98 Integration & Escalations (B04):** Merged PR #98 (`b4ceadb`) from `origin/sprint-3-staging`; wired `TASK_REASSIGNED` in `AssignmentRepository.Reassign`, `now` clock injection into `AssignmentUnitOfWork` for `AssignmentRepository.AdminSearch`, active delegate reminders in `SlaRepository`, `?taskId` highlight in `EscalationsPage.tsx`, and `e2e/notifications-sla-escalation.spec.ts` (`E2E-11`, `E2E-15`).
- [ ] **Verification & Test Suite:** Record final typecheck, lint, build, unit/API/contract/component, release, PostgreSQL and browser results in `verification.md`. Preserve initial failures and existing skips; do not describe the full suite as passed when a component test failed. Native disposable PostgreSQL is available locally; Docker is not required for this verification environment.
- [ ] **Delivery & Governance Gates:** `ai_use.md` updated per `AGENTS.md`, scoped atomic commits reviewed, teammate PR review on `sprint-3-staging`, and reviewed promotion to `dev` and `main`.
