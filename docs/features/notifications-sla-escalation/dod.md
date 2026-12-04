# Definition of Done — Issue #15: Notifications, SLA & Admin Escalation

**Status:** Integrated inbox and escalation navigation checks passed locally; hosted CI and independent teammate approval remain pending. See [verification.md](verification.md) and [STS](sts.md).\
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
- [x] **PR #98 Integration & Escalations (B04):** Merged PR #98 (`b4ceadb`) from `origin/sprint-3-staging`; wired `TASK_REASSIGNED` in `AssignmentRepository.Reassign`, `now` clock injection into `AssignmentUnitOfWork` for `AssignmentRepository.AdminSearch`, active delegate reminders in `SlaRepository`, authorized paginated `?taskId` locator and highlight in `EscalationsPage.tsx`, and `e2e/notifications-sla-escalation.spec.ts` (`E2E-11`, `E2E-15`).
- [x] **Integrated Verification & Test Suite:** Merged web tests passed 428/428, focused notification/bell tests 55/55, feature browser tests 2/2, plus typecheck, lint and build. Prior API (323), contracts (70), PostgreSQL (314), release (14) and full browser (62) results remain dated pre-integration evidence; unchanged backend suites were not repeated. See `verification.md`.
- [ ] **Delivery & Governance Gates:** `ai_use.md` updated per `AGENTS.md`, scoped atomic commits reviewed, teammate PR review on `sprint-3-staging`, and reviewed promotion to `dev` and `main`.

## Historical acceptance and release evidence

Baseline 6e9165a hosted CI success is historical evidence from the supplied review. That earlier remediation recorded passing typecheck, lint, build, API (323), contracts (70), release (14), initialization (1), PostgreSQL integration (314, zero skips), full Playwright (62, zero skips), and required notification regressions. Two web failures were reproduced in that earlier round. The [verification record](verification.md) preserves the recovery evidence and the subsequent full web pass.

## Locator remediation acceptance and release gates

- [x] **Local revision verification** — UI-15, E2E-11, static checks, application tests, PostgreSQL integration and the full browser suite passed. See [verification.md](verification.md) for command results and [PR #100](https://github.com/oangsa/approval-system/pull/100) for hosted checks.
- [ ] **Independent review** — Obtain teammate approval for the remediation of the December 4 finding on PR #100. [Review finding](https://github.com/oangsa/approval-system/pull/100#pullrequestreview-6182484195)
- [ ] **Release** — Complete Cloud Scheduler provisioning and live invocation, plus reviewed branch promotions.


## Pending-navigation P2 remediation (December 4)

- [x] Reproduce the pending-destination race against `0e1e679` using a controlled data-router regression before changing production code.
- [x] Integrate the real route pending state, commit-time cancellation, current-operation guards and idle restart; preserve exact UUID verification and the two-correction budget.
- [x] Extend UI-15 through LOC-19 and pass focused notification tests (35/35), PostgreSQL integration (314/314), release tests (14/14), and focused E2E-11/E2E-15 (2/2).
- [x] Complete final full static/application/browser checks and independent subagent review: 816 application tests and 62/62 full browser tests passed, no blocking review findings; see the appended current-round evidence in `verification.md`.
- [ ] Obtain hosted CI success and renewed independent teammate approval from @oangsa on the published remediation HEAD. Prior approvals/checks do not establish approval of this P2 fix.
- [ ] Complete the separate production Scheduler/live invocation and historical credential-alert verification gates before release.

The attachment reported passing hosted CI on `7a99160`; it was absent from the original local baseline and has now been fetched for integration. Its checks do not verify the integrated changes.

- [ ] **Final revision hosted CI:** Pending.
- [ ] **Independent teammate review:** Pending.
- [ ] **Production release:** Scheduler provisioning and live invocation, reviewed promotions and deployment pending.

Latest review: [PR #100 review, December 4](https://github.com/oangsa/approval-system/pull/100#pullrequestreview-6185810606)
