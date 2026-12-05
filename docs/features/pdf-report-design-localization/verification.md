# Issue #17 Verification Ledger

**Date:** 2026-12-05 (Asia/Bangkok)
**Verified source revision:** b83e893a5db133bae071e51f1c528d3984a08ff3. The following documentation commit records these results without changing source or tests.
**Branch:** feature/17-sprint-3-full-stack-pdf-reports-responsive-ui-dark-mode-i18n.
**Status:** Latest staging merged, incoming screen integration completed, and local automated gates passed. CI, independent teammate acceptance and reviewed promotion remain external gates; no release or issue closure is claimed.

## Current continuation and scope

Fetched origin/sprint-3-staging at 49aa61f and merged it into the existing feature branch as bab7b80. Resolved conflicts by retaining Issue #17 PDF binary transport, shared cookie/context preferences and localized responsive foundations alongside staging's resource versions, recovery-cookie sequencing, notifications, account administration, reviewer reassignment, delegation and bulk actions. Both AI histories and feature traceability records were retained.

Completed Thai/English integration of the delivered #14–#16 consumers, shared typed catalogs, safe code-based errors and request IDs, Bangkok dates, assignment/status labels and public account preference controls. Language changes preserve form drafts, active confirmations, one-time acknowledgment, queue selection and retry state. API enum keys, permissions, workflow logic and the aggregate-only current-page PDF scope remain unchanged. No new dependency or Issue #17 schema migration was added; staging's existing migrations were applied only to the disposable test database.

## Observed verification

| Gate | Actual result | Local evidence |
| --- | --- | --- |
| npm run check | Passed: typecheck, lint, 104 files / 879 tests, and all workspace builds; exit 0 | artifacts/issue17/dec05-check-verified.log |
| RUN_BUILT_HTTP_SMOKE=1 npm run test:integration | Passed: 31 files / 323 tests; exit 0 | artifacts/issue17/dec05-postgres.log |
| npm run test:initialization | Passed: isolated empty-database initialization regression; exit 0 | artifacts/issue17/dec05-initialization.log |
| npm run test:release | Passed: 14 tests; exit 0; fake cloud commands only | artifacts/issue17/dec05-release-tests.log |
| npm run test:e2e | Passed: 80 Chromium tests; exit 0 | artifacts/issue17/dec05-e2e.log |
| Diff checks | Passed outside verbatim AI prompts; prompt trailing spaces retained intentionally | git diff --check and staged review |
| Supplemental agent review | Core merge and completed localization review returned no current findings; caught bulk fixture wrapper defect was corrected and verified | Agent review in this continuation; not teammate approval |

Browser coverage extends the existing English/Thai × light/dark matrix to delegation, notifications, escalation routing, user administration and department administration across the existing 390/820/1440px placements. A new mobile public-account scenario verifies live language switching preserves registration inputs, explicit dark/language cookies survive reload, and recovery routes share preferences without page overflow. Representative new Thai dark mobile screenshots were inspected for wrapping, clipping and readable controls. These automated and visual checks are not a blanket assistive-technology certification.

## Environment, failures and recovery

Windows / Node.js 24 / native PostgreSQL 18 / Chromium. The existing disposable cluster under artifacts/issue17/pg-current was restarted on 127.0.0.1:55439 after its previous 55438 port failed to bind. The real-PG suite used the isolated workflow_test database. Before initialization/browser verification, the server's actual data_directory was checked against this task's cluster, then only that disposable database was recreated, migrated and seeded. No development or production database was reset.

Initial focused localization checks caught a timezone suffix, obsolete localStorage expectations, catalog key collisions and test wrappers/mocks; corrections retained business and retry assertions. The initial full workspace run passed 103 files / 877 tests and failed two outdated shell expectations (navigation ordering and language persistence). Their repairs assert the exact role union, absence of unauthorized links, actual language buttons, cookie persistence and document language. A subsequent typecheck caught an unsupported exact option on a Testing Library role query; removing the unsupported option retains default exact string matching. The final complete run above passed with all assertions and timeouts retained. Initial outputs remain in dec05-check.log and dec05-check-final.log; focused passing checks do not replace the complete final result.

The first browser run passed 77/80. One obsolete header-select test now exercises the real mobile account language buttons, persistence after reload, visible control bounds at 320/390px, drawer/account access and desktop hit area. Two reassignment scenarios exposed a missing explicit Bangkok suffix; the localized timezone label was restored without weakening the original SLA assertion, and English/Thai component checks were added (40 focused component tests passed). A focused rerun passed the header and delegation flows and reached an obsolete SLA display assertion expecting the raw APPROVED enum. That assertion now checks the localized Request status: Approved. message; the complete SLA scenario passed on rerun. Initial and focused outputs are preserved in dec05-e2e-initial.log, dec05-e2e-focused.log and dec05-e2e-focused-final.log. The complete final browser result above is separate from these focused checks.

Docker image builds, PostgreSQL 17 CI execution, independent @oangsa teammate review, clause-level manual acceptance and reviewed feature → sprint-3-staging → dev → main promotion remain pending. Docker CLI is installed but docker info could not connect to the Docker Desktop Linux engine pipe, so local image builds were not run. No direct staging/dev/main push, deployment, production migration, history rewrite or self-approval was performed. Logs, test clusters and screenshots are ignored local artifacts rather than committed production data.

## Historical baseline — 2026-12-04

The following preserved record describes the pre-integration revision and its then-pending dependencies. It does not supersede the current continuation above.


**Date:** 2026-12-04 (Asia/Bangkok)
**Features:** R17 responsive UX, O21 PDF export, O24 dark mode, O25 Thai/English UI.
**Branch:** `feature/17-sprint-3-full-stack-pdf-reports-responsive-ui-dark-mode-i18n`.
**Verified implementation revision:** `af5acde01e5bc98eba1140d9c283f02af7ae282c`. The subsequent documentation commit records these results without changing application code or tests.
**Status:** Automated workspace, real-PostgreSQL and browser gates passed. Independent teammate review and reviewed branch promotion remain pending; this ledger does not close the issue or approve a release.

### Environment and scope

Windows, Node.js 24.22.1, npm 11.19.1, native PostgreSQL 18, Playwright 1.60.0/Chromium. Docker was unavailable. A new disposable cluster was initialized under `artifacts/issue17/pg-current`, bound to 127.0.0.1:55438, with the repository's `workflow_test` role/database and synthetic seed data. All migrations and seeds were run before integration, and the disposable database was recreated before browser tests. PostgreSQL 18 differs from the Docker test service's PostgreSQL 17; CI remains a separate environment gate. No development or production database was reset.

Backend PDF export was already committed at `6ba0c1e`. This continuation preserved the existing frontend work, completed the theme startup fix and localized browser expectations, then committed preferences, responsive shell/statuses, delivered-screen localization, guarded PDF downloads and browser coverage separately. No business behavior from Issues #14–#16, schema migration, extra export scope or new localization dependency was added.

### Observed commands and results

| Gate | Result | Local evidence |
| --- | --- | --- |
| `npm run check` (typecheck, lint, Vitest, all workspace builds) | Passed: typecheck, lint, 82 test files / 727 tests, API/web/contracts builds (exit 0) | `artifacts/issue17/current-check-bounded.log` |
| Controlled full `npm test -- --maxWorkers=2` | Passed: 82 files, 727 tests; original five-second timeouts and assertions retained | `artifacts/issue17/current-unit-two-workers.log` |
| `RUN_BUILT_HTTP_SMOKE=1 npm run test:integration` (PowerShell environment assignment) | Passed: 22 files / 256 tests, including built HTTP smoke (exit 0, no skipped cases) | `artifacts/issue17/current-postgres-uncontended.log` |
| `npm run test:e2e` | Passed: 72 Chromium tests in 4.6 minutes (exit 0) | `artifacts/issue17/current-e2e.log`; screenshots/traces under `artifacts/playwright` |
| Source/test staged diff checks | Passed before each source/test commit | Reviewed staged diffs and `git diff --cached --check` |
| Complete documentation diff check | Reports trailing spaces only in three verbatim user-prompt lines in `ai_use.md`; retained to satisfy exact-prompt recording | `artifacts/issue17/current-diff-check.log` |
| Independent teammate review, staging/dev/main promotion, release | Not run; external gates | No self-approval, merge or deployment claimed |

Logs and synthetic database files are ignored local artifacts; they are not part of the pushed source. Suite results establish the executed automated checks, not blanket manual accessibility or release acceptance.

### Coverage and remaining acceptance gates

| Criteria | Implementation and executable evidence | Remaining limits |
| --- | --- | --- |
| AC01–02, PDF filters, scope, binary contract | Existing shared `ReportingService.Search` export path; `reportPdfRenderer.test.ts`, API `reportingPdf.test.ts`, real-PG `reportingPdf.test.ts` and report download browser scenarios | Future #14 ownership/delegation consumers require their own integration proof |
| AC03, accessible download and recovery | Shared guarded binary transport, sanitized filenames/object-URL cleanup, abort/session-generation protection; HTTP and Reports component tests plus browser PDF/privacy cases | No all-pages export or CSV implied |
| AC04–06, theme and localization | SSR-readable non-sensitive preferences, typed catalogs, metadata fallback, Bangkok/Gregorian instant formatting, unchanged calendar dates; preference/i18n unit and component tests, theme/language browser matrix | Future #14–#16 screens remain with their owning issues |
| AC07–09, statuses/responsiveness/keyboard | Semantic Lucide status labels and light/dark tokens, desktop collapse, native modal mobile drawer, existing card/dialog/form composition; status/shell/component tests and responsive browser cases at 390/820/1440px | Independent visual, assistive-technology and clause-level acceptance review still required |
| AC10, safe errors and account isolation | Stable-code localized error presenter and existing authorization/session guards; transport, request/report and session-isolation tests | Tests cover their explicit cases; no new authorization path |
| AC11, integrated regression | Actual gate results above | Local automated gates passed. CI on the repository's PostgreSQL 17 image and independent acceptance/review remain external. |
| AC12, delivery | Scoped commits pushed to the existing feature branch under current user authorization | @oangsa teammate review and reviewed PR promotion to sprint-3-staging, dev and main remain external |

The STS defines verification targets and points here for current execution results; passing a suite does not silently approve unreviewed acceptance clauses. Actual status tests are in `apps/web/tests/components/status.test.tsx`, and responsive browser checks are in `e2e/responsive-a11y.spec.ts`; no nonexistent accessibility test file is claimed.

### Failures, diagnosis and recovery

Initial integration setup omitted seed roles and failed foreign-key checks. After recreating and seeding the new cluster, 255/256 tests passed; its remaining migrator-ownership fixture expected the `workflow_test` role supplied by the repository's Compose setup. Matching that disposable role resolved that environment mismatch. The next 255/256 run failed only the built API startup-readiness check while the unbounded workspace suite ran concurrently. Its isolated rerun passed (1 passed, 255 filtered skips); that filtered run was not treated as a full-suite pass. The final uncontended result is recorded above.

The initial workspace runs exposed a reproducible system-dark startup flash; the provider could remove the pre-paint dark class before reading the OS preference. The fix reads the system preference when applying the initial theme, and its regression now passes. Long editor/wizard tests timed out under the 16-CPU host's unbounded file parallelism. Ordinary fixture text now uses paste, independent editor concerns are separate tests, and edited conditions/name/version are still verified across Disable and Save. Typed comma behavior remains tested. A controlled two-worker run passed all 727 tests, so the root runner now caps workers at two without changing timeouts, assertions, test inclusion or explicit in-test concurrency. Earlier unbounded failures are retained in `current-check.log` and `current-check-final.log`.

Two historical browser failures asserted obsolete raw network text; assertions now check the localized safe message while retaining recovery, preserved inputs and retry checks. Historical logs from prior sessions were used only as diagnostic leads and were not reported as results on this revision.

The final workspace run passed with the committed two-worker configuration. The final PostgreSQL run passed all 256 tests in 172.49 seconds with built HTTP smoke enabled; the full Chromium run passed all 72 tests. Representative current-run screenshots of the Thai dark public page, Thai dark mobile administration page and English mobile Reports page were inspected for clipping and readability. This visual spot check is not a full accessibility certification.
