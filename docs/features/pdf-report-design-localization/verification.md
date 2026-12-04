# Issue #17 Verification Ledger

**Date:** 2026-12-04 (Asia/Bangkok)
**Features:** R17 responsive UX, O21 PDF export, O24 dark mode, O25 Thai/English UI.
**Branch:** `feature/17-sprint-3-full-stack-pdf-reports-responsive-ui-dark-mode-i18n`.
**Verified implementation revision:** `af5acde01e5bc98eba1140d9c283f02af7ae282c`. The subsequent documentation commit records these results without changing application code or tests.
**Status:** Automated workspace, real-PostgreSQL and browser gates passed. Independent teammate review and reviewed branch promotion remain pending; this ledger does not close the issue or approve a release.

## Environment and scope

Windows, Node.js 24.22.1, npm 11.19.1, native PostgreSQL 18, Playwright 1.60.0/Chromium. Docker was unavailable. A new disposable cluster was initialized under `artifacts/issue17/pg-current`, bound to 127.0.0.1:55438, with the repository's `workflow_test` role/database and synthetic seed data. All migrations and seeds were run before integration, and the disposable database was recreated before browser tests. PostgreSQL 18 differs from the Docker test service's PostgreSQL 17; CI remains a separate environment gate. No development or production database was reset.

Backend PDF export was already committed at `6ba0c1e`. This continuation preserved the existing frontend work, completed the theme startup fix and localized browser expectations, then committed preferences, responsive shell/statuses, delivered-screen localization, guarded PDF downloads and browser coverage separately. No business behavior from Issues #14–#16, schema migration, extra export scope or new localization dependency was added.

## Observed commands and results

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

## Coverage and remaining acceptance gates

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

## Failures, diagnosis and recovery

Initial integration setup omitted seed roles and failed foreign-key checks. After recreating and seeding the new cluster, 255/256 tests passed; its remaining migrator-ownership fixture expected the `workflow_test` role supplied by the repository's Compose setup. Matching that disposable role resolved that environment mismatch. The next 255/256 run failed only the built API startup-readiness check while the unbounded workspace suite ran concurrently. Its isolated rerun passed (1 passed, 255 filtered skips); that filtered run was not treated as a full-suite pass. The final uncontended result is recorded above.

The initial workspace runs exposed a reproducible system-dark startup flash; the provider could remove the pre-paint dark class before reading the OS preference. The fix reads the system preference when applying the initial theme, and its regression now passes. Long editor/wizard tests timed out under the 16-CPU host's unbounded file parallelism. Ordinary fixture text now uses paste, independent editor concerns are separate tests, and edited conditions/name/version are still verified across Disable and Save. Typed comma behavior remains tested. A controlled two-worker run passed all 727 tests, so the root runner now caps workers at two without changing timeouts, assertions, test inclusion or explicit in-test concurrency. Earlier unbounded failures are retained in `current-check.log` and `current-check-final.log`.

Two historical browser failures asserted obsolete raw network text; assertions now check the localized safe message while retaining recovery, preserved inputs and retry checks. Historical logs from prior sessions were used only as diagnostic leads and were not reported as results on this revision.

The final workspace run passed with the committed two-worker configuration. The final PostgreSQL run passed all 256 tests in 172.49 seconds with built HTTP smoke enabled; the full Chromium run passed all 72 tests. Representative current-run screenshots of the Thai dark public page, Thai dark mobile administration page and English mobile Reports page were inspected for clipping and readability. This visual spot check is not a full accessibility certification.
