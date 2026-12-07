# Issue #15 verification

## Baseline and scope

Worktree: `artifacts/issue-15-worktree`, branch `feature/15-sprint-3-full-stack-notifications-sla-admin-escalation`, base `b4ceadbc65f78298cefd43fa2087075f84c5123b` plus the existing uncommitted implementation. This record concerns the December 2 audit findings B01–B07 and N01–N04. The approved design decisions also named B01–B05 are separate identifiers.

The Issue #17 worktree and its existing edits are outside this task. The original remediation did not authorize publication. On 2026-12-03, @kittipichcha selected both withdrawal-recipient groups and authorized scoped commits and a pull request to sprint-3-staging. The requester will arrange a separate review. Merge, deployment and cloud resource creation remain outside this authorization.

## Environment

Windows, Node.js/npm, installed dependencies, native PostgreSQL 18.1. A new cluster was initialized under ignored `artifacts/issue15-postgres` and bound to `127.0.0.1:55432`; the existing target guard confirmed the disposable `workflow_test` database before migration and seeding. A second fresh cluster under `artifacts/issue15-browser-postgres` used port `55433` for browser tests. Each suite used its own guarded test state. No development database was used. Docker is unavailable.

The filesystem sandbox prevented Vite/esbuild from resolving the worktree configuration. The same existing checks were retried outside the sandbox. This is an environment limitation, not a successful sandboxed check.

## Initial reproduction and checks

| Check | Result | Evidence |
| --- | --- | --- |
| `npm run check`, sandboxed | Failed before frontend type generation completed | `artifacts/issue15-check-baseline.log`: esbuild access denied |
| `npm run check`, outside sandbox | Typecheck and lint passed; default Vitest failed, so build did not run in this command | `artifacts/issue15-check-baseline-unsandboxed.log`: 733 passed, 2 failed out of 735; both failures were the already reported 5000 ms timeouts in `adminRequestTypes.test.tsx` |
| `npm run db:test:migrate` and `npm run db:test:seed` | Passed on the fresh isolated cluster | `artifacts/issue15-migrate.log`, `artifacts/issue15-seed.log` |
| First `npm run test:integration` | 279 passed, 10 failed, 2 skipped across 28 files | `artifacts/issue15-postgres-baseline.log`; exposed notification fixture/clock/assertion and migration compatibility failures. Backend edits were being prepared concurrently, so this is diagnostic evidence, not a frozen final baseline. |
| `npm run test:release`, default Windows bash | Failed | `artifacts/issue15-release.log`; Windows selected WSL bash, which did not propagate the expected fixture environment |
| `npm run test:release`, installed Git Bash first on process `PATH` | Passed: 14/14, zero skips | `artifacts/issue15-release-git-bash.log`; no release source changes were needed |

## Audit remediation verification before the final withdrawal decision — 2026-12-03

| Check | Result | Evidence and limits |
| --- | --- | --- |
| `npm run typecheck` | Passed, exit 0 | All workspaces, React Router type generation, and root TypeScript; `artifacts/issue15-typecheck-final.log` |
| `npm run lint` | Passed, exit 0 | `artifacts/issue15-lint-final.log`; the initial brace-style failures in new component tests were corrected |
| `npm run build` | Passed, exit 0 | API, client/SSR web build, and contracts; `artifacts/issue15-build-final.log` |
| Focused notification component suites | 19/19 passed | `notificationBell.test.tsx` and `notifications.test.tsx`; late poll/inbox responses, newer unread notification after mark-all, overlapping mutations, failed mutation recovery, pagination, localization/themes, focus, and real reassignment dialog coverage |
| `npm test -- --maxWorkers=2` | Failed: 745 passed, 2 failed, 747 total across 91 files | `artifacts/issue15-vitest-final.log`: existing `adminRequestTypes.test.tsx:217` 5000 ms timeout and `requestTypeFilter.test.tsx` timing/mock failure. Issue #15 suites passed in this run. Assertions and timeout limits were not relaxed. |
| Isolated rerun of those two component files, one worker | 7 passed, 1 failed | `artifacts/issue15-unrelated-isolated.log`: request-type filter passed; admin editor timeout remained reproducible. These unrelated source/test files were not changed. |
| `RUN_BUILT_HTTP_SMOKE=1 npm run test:integration` | Passed: 28 files, 293 tests, zero skips, exit 0 | `artifacts/issue15-postgres-final.log`; fresh migrated/seeded integration database, actual independent-connection races, migrations, runtime grants, ownership, HTTP listener and restart checks |
| `npm run db:test:up`, `npm run db:test:migrate`, `npm run db:test:seed`, `npm run db:test:down` | Passed against isolated PostgreSQL 17. Fresh databases were used for each full browser and integration run. |
| `RUN_BUILT_HTTP_SMOKE=1 npm run test:integration` | Clean serial rerun passed, 314 tests across 30 files. The initial run had 313 passes and one API-restart timeout. A decisions-only rerun passed the restart test and hit a duplicate fixture from the reused database. The fresh full rerun passed both cases. |
| `npm run test:e2e -- e2e/notifications-sla-escalation.spec.ts` | Passed: 2/2, zero skips, exit 0 | `artifacts/issue15-e2e-final.log`; separate fresh browser database. E2E-11 includes authenticated document-response privacy assertions; E2E-15 covers delayed old-account results. This was the feature browser file, not the full browser suite. |
| `npm run test:release`, Git Bash first on process `PATH` | Passed: 14/14, zero skips, exit 0 | `artifacts/issue15-release-git-bash.log`; includes exact internal proxy routing. These tests use release command fixtures and do not deploy anything. |
| `npm run sla:process --workspace @workflow/api -- --batch-size=500`, twice | Passed, exit 0 both times | `artifacts/issue15-cli-smoke.log`; guarded browser test database explicitly supplied as the process database. First run: 1 processed, 1 reminder, 3 escalations. Immediate retry: all zero. |
| `npm run test:initialization` | Passed: 1/1, zero skips, exit 0 | `artifacts/issue15-initialization.log`; browser test database recreated and migrated without seeding first, as required by the initialization fixture |
| `git diff --check` | Three trailing-space findings in `ai_use.md` | All three spaces belong to exact user prompts, preserved verbatim as required by `AGENTS.md`. The check on all other changed files passed; no source whitespace finding was hidden or suppressed. |

The PostgreSQL diagnostic failures were corrected through test fixtures and assertions: valid missing-slot setup without deleting immutable notifications; activation-derived deadlines; explicit raw timestamp parsing; SQLSTATE assertions outside savepoint rollback boundaries; current migration journal/deployment-script compatibility; historical delegation fixtures; real backlog isolation and owned-request cleanup. The original test timeouts and behavior assertions remain in force. Historical migrations `0000`–`0019` have no working-tree diff.

## Finding disposition

| Audit ID | Disposition | Implementation and evidence |
| --- | --- | --- |
| B01 | Fixed | Pending mutations defer searches, invalidate earlier results and trigger authoritative revalidation after settlement. Blanket mark-all timestamp reconciliation was removed. The 19 component regressions cover late results, newer unread rows, overlapping operations and recovery. |
| B02 | Fixed with owner decision on 2026-12-03 | @kittipichcha selected both `ACTIONABLE` and `WAITING` currently assigned reviewers. Withdrawal persists one notice per distinct reviewer, excludes the requester and decided slots, and preserves same-key replay. The PostgreSQL regression failed before the predicate correction and passed afterward (5/5 focused file). See the decision in `acceptance-criteria.md`. |
| B03 | Fixed | `WAITING` reassignment emits no premature notification; activation notifies the replacement once. Real PostgreSQL regression also preserves task identity/deadline behavior. |
| B04 | Fixed | Candidate SQL, locked recipient resolution and application emission require an eligible original grantor. PostgreSQL cases cover inactive, role-removed, requester and eligible grantors, plus independent admin escalation. |
| B05 | Fixed | Removed unused duplicate SLA builders, keys and supporting types from `NotificationRules`; live privacy-safe SLA factories remain in `SlaRules`. |
| B06 | Fixed | Both mutation routes accept blank/strict `{}` bodies, reject malformed JSON with 400 and unexpected data with 422, before mutation. HTTP regressions preserve unread state on rejection. |
| B07 | Feature coverage/docs and database/browser execution repaired; overall gate remains open | Added actual dialog/409/success, locale/theme and pagination cases; aligned migration/proxy docs and evidence. PostgreSQL, feature browser, build, typecheck, lint and release checks passed. The unrelated full-suite failures above prevent claiming every completion gate passed; audit B02 is resolved by the recorded owner decision. |
| N01 | Fixed | One SQL statement with total/page CTEs gives a shared MVCC snapshot, including empty/out-of-range pages; real PostgreSQL pagination tests pass. No deterministic concurrent-insert interleaving test was added. |
| N02 | Fixed | Authoritative unread refresh, valid-page recovery and successful mutation error clearing; component regressions cover single/all mutations and page two. |
| N03 | Fixed | Feature docs match published string schemas, ten-filter bound and physical index names; no shared wire-contract amendment was introduced. |
| N04 | Fixed | Authenticated SSR privacy checked in E2E-11; SLA identity environment validation tests added; outside pointer dismissal preserves clicked-target focus while Escape restores bell focus. |

A test name or checked implementation box is not proof of behavior. The full test run still failed despite the focused and PostgreSQL/browser successes. Local source/test revisions can be identified with the adjacent source manifest, which hashes UTF-8 source bytes with CRLF normalized to LF to match repository text normalization. Verification was performed before packaging into the authorized scoped commits; the PR records the published revision.

Independent review, hosted CI, production-equivalent scheduler identity/invocation evidence, and the repository's reviewed branch promotions are external delivery gates. Local tests do not substitute for those gates.

## Approved withdrawal audience and publication — 2026-12-03

The owner requested: "Notify both then commit and make pr for me". `RequestRepository.Withdraw` now selects pre-cancellation slots in both `ACTIONABLE` and `WAITING`, deduplicates reviewer IDs, and excludes the requester. The focused PostgreSQL test also covers decided-slot exclusion, current cycle identity and same-key replay. Withdrawal notices link to the request, while future-stage reassignment notices remain deferred until activation; these are separate event policies.

The authorized publication uses scoped atomic commits on the existing feature branch and a normal fast-forward push, followed by a PR to `sprint-3-staging`. No independent review, self-approval, merge or release is included. The prior full-suite component failures remain disclosed.

### Verification after the approved withdrawal change

| Check | Result | Evidence |
| --- | --- | --- |
| Withdrawal PostgreSQL regression | Failed before correction, passed afterward: 5/5 | Both reviewer groups, duplicate reviewer, requester/decided-slot exclusions, current-cycle key and same-key replay |
| API typecheck, API build and full lint | Passed, exit 0 | `artifacts/issue15-b02-typecheck.log`, `issue15-b02-build.log`, `issue15-b02-lint.log` |
| Full PostgreSQL rerun with built HTTP smoke enabled | 292 passed, 1 failed, 293 total; zero skips | `artifacts/issue15-b02-postgres.log`: the built restart test failed its unchanged startup-readiness assertion at `decisions.test.ts:637`. All notification, migration, privilege, SLA and concurrency cases passed. |
| Isolated restart check with the same limits | Passed: 1 selected test; 56 excluded by the name filter | `artifacts/issue15-b02-restart-isolated.log`; no timeout or readiness-loop change was made. The broader failure remains recorded, so this is not a claim that the rerun passed as a whole. |

Packaging also removed incidental trailing spaces/extra EOF whitespace from two new source/test files. No expressions or assertions changed during that cleanup. The source manifest uses repository-normalized LF bytes and covers all 86 source/test/config files in the scoped commits.

## GitGuardian check investigation — 2026-12-03

PR #100 at `985d9fd` failed GitGuardian check `144018887482` with two Generic Password occurrences belonging to the same incident, `42444917`. Both point to runtime-generated browser fixture expressions introduced in commit `50d65b5`, at lines 120 and 318 of `e2e/notifications-sla-escalation.spec.ts`. These expressions contain a cryptographically random UUID, not a committed production credential. The source correction uses `randomUUID()` directly for both fixture passwords. No scanner exclusion, ignored path, neutral conclusion or weakened assertion is introduced.

The two GitHub Verification jobs on the original PR head completed successfully: [PR verification](https://github.com/oangsa/approval-system/actions/runs/47037980054) and [push verification](https://github.com/oangsa/approval-system/actions/runs/47037930523). Local scoped ESLint passed. During initial browser verification (`artifacts/issue15-secret-e2e.log`), E2E-11 passed and E2E-15 timed out; its trace was retained for diagnosis rather than treating the run as passed.

Inspection of the retained `trace.zip` confirmed that `page.goto("/notifications")` performed a full document reload and refreshed User A's access token via `POST /api/v1/auth/refresh`; whenever `iat` crossed a one-second boundary between `login()` and `refresh`, `TokenProvider.Sign` issued a different HS256 JWT (`...RdW1tPNhSoP_ljLM` to `...bHJmZYWnR2b9WlL8`), so the exact old-token route predicate missed both refresh search requests and `await capturedRequest` timed out before sign-out began. Updated `E2E-15` in `e2e/notifications-sla-escalation.spec.ts` to capture and hold both armed authenticated User A `/api/v1/notifications/search` responses (`refresh()` and `retryInbox()`, `200 OK`) before sign-out, disarming interception once both are captured while keeping all existing timeouts and assertions unchanged.

| Check | Result | Evidence |
| --- | --- | --- |
| `npm run lint` | Passed, exit 0 | Full workspace ESLint after `E2E-15` capture fix |
| `npm run typecheck` | Passed, exit 0 | Full workspace React Router typegen and TypeScript (after one transient Windows sandbox `EPERM` `mkdir` retry) |
| `npm run db:test:up`, `npm run db:test:migrate`, `npm run db:test:seed`, `npm run db:test:down` | Passed against isolated PostgreSQL 17. Fresh databases were used for each full browser and integration run. |
| `RUN_BUILT_HTTP_SMOKE=1 npm run test:integration` | Clean serial rerun passed, 314 tests across 30 files. The initial run had 313 passes and one API-restart timeout. A decisions-only rerun passed the restart test and hit a duplicate fixture from the reused database. The fresh full rerun passed both cases. |
| `npm run test:e2e -- e2e/notifications-sla-escalation.spec.ts` | Passed: 2/2, zero skips, exit 0 | `artifacts/issue15-capture-e2e.log`; isolated browser PostgreSQL on `127.0.0.1:55433`, ports `15173`/`15174` |
| `npm run test:e2e -- e2e/notifications-sla-escalation.spec.ts -g E2E-15 --repeat-each=5` | Passed: 5/5, zero skips, exit 0 | `artifacts/issue15-capture-e2e-repeat.log`; verified across consecutive runs spanning one-second JWT `iat` boundaries |
| `source-manifest.sha256` | Verified, 86/86 | Updated LF-normalized SHA-256 for `e2e/notifications-sla-escalation.spec.ts`; all other 85 tracked files unchanged |

[GitGuardian documents](https://docs.gitguardian.com/internal-monitoring/prevent/detect-secrets-in-real-time-in-github) that PR checks scan each commit, so a later forward commit alone cannot erase an earlier commit's occurrence. With explicit owner authorization on 2026-12-03, the verified `e2e/notifications-sla-escalation.spec.ts` fix and synchronized evidence were folded into the two unmerged feature-branch commits (`feat(notifications): add shared inbox and escalation routing` and `docs(sla): record contracts and verification evidence`) via interactive rebase from `884f5bc` and published with `--force-with-lease`, removing the flagged template expression from the PR commit range while preserving the verified source tree byte-for-byte.


## PR #100 review remediation (`684e5aa` baseline) — 2026-12-03

| Finding | Disposition | Implementation and evidence |
| --- | --- | --- |
| B01 | Fixed | Added shared `revalidate()` in `NotificationProvider.tsx` to refresh both `NotificationBell` and the currently mounted `/notifications` inbox on 45-second visible polls, visibility return, and post-mutation settlement, plus `deactivateInbox()` lifecycle cleanup in `NotificationsPage.tsx` on unmount. Added component regressions covering open-inbox 45s arrival, remote mark-read sync, hidden/visible transitions, pending-mutation deferral, out-of-range unread page recovery, and inbox unmount cleanup (`21/21` passed across `notificationBell.test.tsx` and `notifications.test.tsx`). |
| B02 | Fixed | Added real PostgreSQL scheduler recovery regression in `apps/api/tests/postgres/slaProcessing.test.ts` (`DB-14 / OPS-04`): injects a deterministic test-only failure during outbox insertion after `scheduled_job_events` claim and `notifications` insert, verifies full rollback of event/notification/outbox rows, closes the original connection, recovers on a fresh runner connection with exact once-per-recipient rows, verifies zero duplicate effects on immediate repeat, and confirms assignee, version, `dueAt`, and request status remain unchanged (`9/9` passed in `artifacts/issue15-b02-recovery.log`). |
| N01 | Fixed | Updated `acceptance-criteria.md` (`E-08`) and `sds.md` to specify exact `/internal/jobs/sla-process` forwarding matching `deploy/proxy.ts` and `scheduler-runbook.md`. |
| N02 | Fixed | Documented `protect_scheduled_job_event_immutability()` (`immutable_scheduled_job_event`, `SQLSTATE '23514'`) and `approval_migrator` ownership of `protect_scheduled_job_event_immutability()` and `bangkok_business_due_at(timestamptz, integer)` in `data-contract.md`. |
| D01 | Fixed with owner decision on 2026-12-03 | Owner approved preserving assignment-versioned reminder identity (`sla-reminder:${slotId}:${dueAtIso}:v${slotVersion}:${recipientId}`) while keeping administrator escalation unversioned (`sla-escalated:${slotId}:${dueAtIso}:${adminId}`). Updated `S-05` in `acceptance-criteria.md`, updated `OPS-03` in `sts.md`, and added a real PostgreSQL `A -> B -> A` reassignment regression in `apps/api/tests/postgres/slaProcessing.test.ts` (`10/10` passed). |
| B03 | Pre-merge `684e5aa` CI passed; final post-merge HEAD CI pending | Hosted CI on `684e5aa` passed `verify` (push `47047019282`, PR `47047028794`) and `GitGuardian Security Checks`. Local post-remediation checks passed `npm run lint`, `npm run typecheck`, `npm run build`, `npm run test:release` (`14/14`), focused notification components (`21/21`), PostgreSQL SLA processing (`10/10`), and feature Playwright E2E (`2/2`). |


## Integration of `origin/sprint-3-staging` (`03d5eab`, PR #99) — 2026-12-03

Merged `origin/sprint-3-staging` (`03d5eab`) into `feature/15-sprint-3-full-stack-notifications-sla-admin-escalation`. Because PR #99 introduced staging migrations `0020_outgoing_speed_demon.sql` and `0021_parallel_bloodstorm.sql` (including `departments_name_unique`), Issue #15's schema and immutability/backfill migrations were renumbered to `0022_notifications-and-scheduled-job-events.sql` and `0023_notifications-immutability-and-sla-backfill.sql` with `0000`–`0021` untouched, synthetic `departments` fixture names in `notifications.test.ts` and `e2e/notifications-sla-escalation.spec.ts` were made unique, `migratorOwnership.test.ts` table count was updated to `39/39`, and `shell.test.tsx`, `cors.ts`, `packages/contracts/src/index.ts`, and `ai_use.md` were reconciled.

| Post-merge Check | Result | Evidence |
| --- | --- | --- |
| `drizzle-kit check` | Passed, exit 0 | Verified `0000`–`0023` journal and snapshot chain |
| `npm run typecheck` and `npm run lint` | Passed, exit 0 | Full merged workspace |
| `npm run test:contracts` and `npm run test:api` | Passed: `70/70` contracts, `322/322` API (`41` files) | Includes merged CORS, routes, OIDC, and notification contracts |
| Merged component suites (`shell`, `notifications`, `notificationBell`) | Passed: `36/36` | Role-filtered navigation with `/admin/users`, `/admin/departments`, `/notifications`, `/admin/escalations`, plus synchronized bell/inbox polling |
| Fresh `0000`–`0023` PostgreSQL migration, seed, and integration suites | Passed: `28/28` across 7 Issue #15 / shared migration & privilege files | `artifacts/issue15-postmerge-migrate.log`, `issue15-postmerge-seed.log`, `issue15-postmerge-pg.log` (`attachmentMigration`, `migratorOwnership`, `runtimePrivileges`, `reviewerLegacyMigrations`, `notificationMigration`, `notifications`, `slaProcessing`). PR #99's `accounts.test.ts` and `departmentNameMigration.test.ts` use `new URL(...).pathname` (POSIX pathing for Linux CI) and were left unmodified on Windows. |
| Post-merge Playwright E2E (`e2e/notifications-sla-escalation.spec.ts`) | Passed: `2/2`, zero skips, exit 0 | `artifacts/issue15-postmerge-e2e.log`; fresh `0000`–`0023` browser DB on `127.0.0.1:55433` with built production web/API servers |
| `source-manifest.sha256` | Verified, `86/86` | Recomputed LF-normalized SHA-256 across all 86 tracked Issue #15 paths (`0022`/`0023`) |

On initial post-merge CI runs (`47116081378` push, `47116091331` PR at `74fd212`), `313/314` PostgreSQL integration tests passed and `departmentNameMigration.test.ts:40` failed because it hardcoded `22` journal entries instead of `journal.entries.length` (`24` after `0022`/`0023`). Updated `departmentNameMigration.test.ts` to use `fileURLToPath` and `journal.entries.length`; verified `1/1` locally against PostgreSQL and pushed for final CI confirmation.

## PR #100 merge-readiness remediation — 2026-12-03 (`6e9165a` baseline)

This historical section recorded local verification and superseded earlier pending final-baseline statements at that time. The implementation is recorded in scoped local commits after `6e9165a`, which identifies the reviewed baseline. The owner subsequently authorized local commits with no push. The supplied independent review reports successful baseline CI runs [47118251741](https://github.com/oangsa/approval-system/actions/runs/47118251741) and [47118240136](https://github.com/oangsa/approval-system/actions/runs/47118240136). Those historical results do not certify the edited tree, and were not independently fetched during this remediation.

| Finding | Current implementation |
| --- | --- |
| B01 | Withdrawal notices remain readable and markable without a request-detail link in either inbox or bell. Request access policy remains unchanged. |
| B02 | Owner authorized one shared persistent Thai/English preference and shell selector. Effective language drives controls, all eight canonical notification title/message pairs, accessibility labels and Bangkok timestamps; explicit choice overrides browser detection. Stable English SSR/hydration and historical custom-copy fallback are covered. |
| B03 / D01 | Existing authorized admin search pages locate and highlight the notification task. Invalid UUID/non-admin access performs no search; missing targets show unavailable/resolved feedback; stale scans are cancelled. No API amendment. Real browser fixture places the task after 20 earlier-due slots and preserves reassignment. |
| N01 | Traceability references migrations 0022/0023; no schema or migration changes. |
| N02 | Mark-all never synthesizes readAt or zero unread totals. Busy state covers authoritative bell/inbox reconciliation. Cached bell rows retain visible error/Retry after failed refresh. Late logout success/failure and superseding-refresh regressions pass. |
| N03 | Current evidence, historical failures, provider placement and separate governance/release gates are synchronized here and in STS/DoD. |
| N04 | Infrastructure raises Domain SchedulerIdentityError; Presentation preserves existing 401/403/503 mapping and DTOs. |

| Local check | Actual result | Evidence |
| --- | --- | --- |
| Toolchain/dependencies | Node 24.22.1, npm 11.19.1; existing installed dependencies used; no dependency changes or npm ci rerun | Tool output in remediation session |
| npm run typecheck | Passed, exit 0 | artifacts/issue15-review-stable-typecheck.log |
| npm run lint | Passed, exit 0 after correcting new test brace formatting | artifacts/issue15-review-stable-lint.log |
| npm run build | Passed, exit 0 | artifacts/issue15-review-stable-build.log |
| npm run test:api | Passed, 323/323 across 41 files | artifacts/issue15-review-api.log |
| npm run test:contracts | Passed, 70/70 across 13 files | artifacts/issue15-review-contracts.log |
| npm run test:release | Passed, 14/14 using Git Bash | artifacts/issue15-review-release-gitbash.log |
| Guarded connection / migrations / seed | Passed against task-created loopback workflow_test cluster at port 55434; migrations 0000–0023 unchanged | artifacts/issue15-review-final-migrate.log; issue15-review-final-seed.log |
| npm run test:initialization | Passed, 1/1 on a fresh unseeded database | artifacts/issue15-review-fresh-initialization.log |
| npm run test:integration with RUN_BUILT_HTTP_SMOKE=1 | Passed, 314/314 across 30 files, zero skips | artifacts/issue15-review-final-integration.log |
| npm run test:web -- --maxWorkers=2 | Failed, 403 passed / 2 failed / 405 total across 43 files | artifacts/issue15-review-final-web-bounded.log |
| Unchanged baseline comparison | Same two failures reproduce on an untouched archived 6e9165a web tree: 6 passed / 2 failed | artifacts/issue15-review-baseline-web-rerun.log |
| Focused N02 recovery and notification suites | Passed, 33/33; includes real Bell error/Retry, late logout success/failure and superseding reconciliation | Implementation agent executed notificationBell, notifications and languageNotification suites |
| Focused real-page E2E-11 | Passed, 1/1 with real database pagination and reassignment | Escalation implementation agent execution |
| Full Playwright on fresh browser database | Passed, 62/62, zero skips, exit 0 (4.9 minutes) | artifacts/issue15-review-stable-e2e.log |
| LF-normalized source manifest | Updated and checked for 100 source/config/test paths, including new shared preference and Domain error | source-manifest.sha256 |

The two remaining web failures are adminRequestTypes.test.tsx:217 (existing 5000 ms UI-12 timeout) and requestTypeFilter.test.tsx:24 (selection assertion and undefined mocked promise). They reproduce independently on the unchanged baseline and remain outside these notification fixes. No assertions, skips or timeout thresholds were weakened; full-suite acceptance remains incomplete.

### Recovery and experiment record

- Sandboxed Vitest startup could not traverse parent configuration directories; tool-approved reruns with the needed filesystem access executed tests. Initial startup failures are not test passes.
- Docker was absent. Existing local PostgreSQL binaries were used; a new cluster was created solely for this task. An initial initialization run against previously seeded data failed its empty-database prerequisite; a fresh unseeded run passed. No existing reused database was erased.
- Initial full integration on the new cluster reported the pre-existing Windows accounts migration-path bug and a missing workflow_test fixture role. A two-line fileURLToPath test setup correction preserved all 18 account assertions, which then passed. The expected disposable role was added. A repeated run without database reset hit existing fixed department-name fixtures; resetting only this task-created database, migrating and seeding produced the final 314/314 pass.
- Default WSL bash did not inherit release-test environment values (9/14 passed); selecting installed Git Bash produced 14/14 without code changes.
- The first full web run under parallel workspace load reported 396 passed / 9 failed, mainly timeouts. A two-worker full rerun retained the original timeouts and reduced this to the same two failures reproduced on the baseline. The isolated current-tree comparison also reported 6 passed / 2 failed.
- Early real-page browser work exposed pagination fixtures accidentally included in a later scheduler assertion; fixture deadlines were corrected without weakening that assertion. A concurrent build then replaced hashed assets during a browser run; subsequent builds and browser runs were serialized. Focused E2E-11 then passed.
- The first full browser run used the older reused database, encountered fixture-dependent failures, and was interrupted. The final full browser run uses the task-created database reset and seeded after integration, matching CI isolation. The interrupted run is not represented as passing.
- The first clean full browser run passed 53/61; all eight failures were existing narrow-screen overflow assertions exposed by the newly added selector. An authenticated geometry differential measured scroll widths 389 at a 320px viewport and 406 at 390px; compact title/account rendering restored exact viewport width. The responsive correction retains the accessible title, visible native selector, icon account access and desktop name, with a new EN/TH browser regression at both widths. Its initial desktop expected title was corrected from Requests to the authoritative My Requests label; desktop account height remains at least 44px. Targeted header/drawer checks passed 3/3, then the complete browser suite passed 62/62. Existing overflow assertions remain unchanged.
- A bounded independent agent review found no B01/B02/B03/N04 defects. N02 review found the cached-bell error gap, which was corrected with a red/green real-Bell regression. This internal review is not teammate signoff or a claim of exhaustive PR #100 review coverage.

### Outstanding gates

| Gate | State |
| --- | --- |
| Local implementation verification | Passed: full Vitest 798/798 across 97 files (web 405/405, API 323/323, contracts 70/70), PostgreSQL 314/314, Playwright 62/62, release 14/14, initialization 1/1, typecheck, lint and build |
| CI on an updated committed revision | Pending hosted run on pushed branch head |
| Independent teammate review | Pending |
| Production Cloud Scheduler provisioning and live identity invocation | Pending release gate |
| Reviewed promotions to sprint-3-staging, dev and main | Pending |

## Local commit packaging

On 2026-12-03 the owner requested “commit but don't push”. Implementation was split into the following scoped commits, with documentation and assistance records in a final separate commit:

- `7d2f8d2` — refactor(sla): isolate scheduler identity failures
- `85bd38f` — test(database): resolve account migrations on Windows
- `5fbc2d2` — fix(notifications): prevent unauthorized withdrawal links
- `97ef1ef` — fix(notifications): reconcile authoritative read state
- `e91d406` — fix(ui): apply shared bilingual notification preferences
- `5d62126` — fix(escalations): locate notification tasks across pages

Commit packaging normalized trailing whitespace in the two new language test files and refreshed their source-manifest hashes. No test semantics or application behavior changed after the recorded verification. Staged whitespace checks pass; no push, merge or deployment was performed. Hosted CI and independent teammate review remain pending.

## Baseline web test resolution and branch push — 2026-12-04

With owner authorization to diagnose, resolve, commit and push:

- **`RequestTypeFilter.tsx` / `requestTypeFilter.test.tsx`:** Traced the failure to the unguarded mount-time 300 ms debounce `useEffect`, which called `setTerm("")` and `setPage(1)` even when `input.trim() === term`, resetting page 2 back to page 1 mid-interaction, unmounting the option button before `fireEvent.click` bubbled to React's root listener, and scheduling a passive search effect that ran after `afterEach(() => vi.resetAllMocks())` returned `undefined`. Guarded the debounce effect when `input.trim() === term` (matching `RequestTypesListPage`), moved `vi.resetAllMocks()` to `beforeEach`, and added a 350 ms regression proving pagination is preserved when search input is unchanged.
- **`RequestTypeEditorPage.tsx` / `FieldEditorCard.tsx` / `ConditionBuilder.tsx` / `RequestTypePreview.tsx` / `adminRequestTypes.test.tsx`:** Instrumented and CPU-profiled the 5000 ms timeout (~8.87 s baseline). Isolated the cost to full-editor React dev JSX rerenders on each keystroke, unconditional `RequestTypePreview` state cloning, Windows `userEvent` `setTimeout(..., 0)` timer ticks, and repeated full-document `getByRole` label/style walks across ~44 controls. Memoized `FieldEditorCard` and `ConditionBuilder` on target field metadata, skipped no-op default-value state updates in `RequestTypePreview`, and eliminated redundant per-keystroke timer/role-scan overhead in `adminRequestTypes.test.tsx` without relaxing the 5000 ms timeout or weakening assertions (`ConditionBuilder` test now completes in ~1.95 s under full parallel load).
- **Verification:** `npm run typecheck`, `npm run lint`, full `npm test` (`97/97` files, `798/798` tests including `405/405` web), and `npm run build` all passed with exit code `0`.

## PR #100 exact-task remediation — 2026-12-04

The December 4 P1 finding applies to reviewed revision `471f0c9`. The locator fix is in `3281716` and the browser regression is in `9ded4b6`. The focused route verifies the exact task UUID against each page response, including after replacing a stale page hint. It reports an unavailable task or a retryable failure when appropriate. Explicit pagination returns to queue browsing. The existing administrator search supplies the routing-only projection. [Review finding](https://github.com/oangsa/approval-system/pull/100#pullrequestreview-6182484195)

Verification used a dedicated Cloud worktree with Node.js 24.22.3, npm 11.19.1, disposable PostgreSQL 17 and Playwright Chromium. Published revision and hosted results are tracked on [PR #100](https://github.com/oangsa/approval-system/pull/100).

| Command or check | Result |
| --- | --- |
| `npm run test:web -- apps/web/tests/components/notifications.test.tsx` | Passed, 26 tests. Covers LOC-01–15, including movement and disappearance during page correction. |
| `npm run test:web -- apps/web/tests/components/notificationBell.test.tsx apps/web/tests/unit/reviewerManagementService.test.ts` | Passed, 17 tests across 2 files. |
| `npm run typecheck`, `npm run lint`, `npm run build` | Passed. |
| `npm test` | Passed, 807 tests across 97 files. |
| `npm run test:release` | Passed, 14 tests. |
| `npm run db:test:up`, `npm run db:test:migrate`, `npm run db:test:seed`, `npm run db:test:down` | Passed against isolated PostgreSQL 17. Fresh databases were used for each full browser and integration run. |
| `RUN_BUILT_HTTP_SMOKE=1 npm run test:integration` | Clean serial rerun passed, 314 tests across 30 files. The initial run had 313 passes and one API-restart timeout. A decisions-only rerun passed the restart test and hit a duplicate fixture from the reused database. The fresh full rerun passed both cases. |
| `npm run test:e2e -- e2e/notifications-sla-escalation.spec.ts` | Passed, 2 tests (E2E-11 and E2E-15) on a freshly migrated and seeded database. |
| `npm run test:e2e` | Passed, 62 tests on a freshly migrated and seeded database. Includes E2E-07, E2E-11 and E2E-15. |
| LF-normalized source manifest and `git diff --check` | Passed, 100 manifest entries. |

An independent agent reviewed the implementation and E2E diff. The local and browser suites cover committed navigation changes and session cancellation. Navigation pending in an unrelated lazy route was outside the exercised scenarios. Independent teammate review remains pending.


## PR #100 pending-navigation P2 remediation — 2026-12-04

This round starts from reviewed HEAD `0e1e6797c7daa1473c8ca2bb4652dffef54f9dcb` in the dedicated `/workspace/approval-pr100` worktree, on the existing feature branch targeting `sprint-3-staging`. The [latest P2 review](https://github.com/oangsa/approval-system/pull/100#pullrequestreview-6185810606) identified a gap in E-05: a late locator response could override a selected destination while its loader was pending. The historical limitation above remains accurate for the earlier revision.

The real route wrapper now forwards `useNavigation().state !== "idle"` as a required property. A layout-effect guard records the latest committed operation/admin/pending state and aborts the active controller before passive cleanup. Every asynchronous continuation verifies controller identity, cancellation and current committed state. Loading and submitting suspend lookup; idle restarts current-route verification. Automatic replacements still use `replace: true`, revalidate the exact UUID and retain their two-correction budget. The API, minimal administrator projection, schema, migrations and dependencies are unchanged.

| Command or check | Actual result | Local evidence |
| --- | --- | --- |
| Baseline LOC-16A regression, before production edits | Failed as expected: the delayed page-two result cancelled pending `/dashboard` navigation; 1 failed, 26 filtered out. This reproduces P2 rather than inferring it from code. | `artifacts/pr100-locator-red.log` |
| Focused notification/component suite after fix | Passed, 35/35. Existing 26 tests retained; nine new controlled data-router regressions cover LOC-16A–D, loading/submitting, late success/failure, LOC-17 resume, LOC-18 replacement and correction budget, LOC-19 filters. | `artifacts/pr100-locator-green.log` |
| Development tooling | Node.js 24.22.3, npm 11.19.1; frozen `npm ci` in this worktree with writable `/workspace/.npm-cache`; no manifest/lockfile changes. | Task command output |
| PostgreSQL migration and seed | Passed on task-created disposable PostgreSQL 17 at loopback port 55433, database `workflow_test`; migrations 0000–0023 unchanged. | `artifacts/pr100-migrate.log`, `artifacts/pr100-seed.log` |
| `NODE_ENV=test RUN_BUILT_HTTP_SMOKE=1 npm run test:integration` | Passed, 314/314 across 30 files, zero skips. | `artifacts/pr100-integration.log` |
| `npm run test:release` | Passed, 14/14, zero skips. | `artifacts/pr100-release.log` |
| Focused real-browser E2E-11 and E2E-15 | Passed, 2/2 on freshly recreated, migrated and seeded test database. | `artifacts/pr100-focused-e2e.log`, `artifacts/pr100-focused-reset.log` |
| `npm run check` | Passed, exit 0: typecheck, lint, all 816 application tests across 97 files, and all workspace builds. Final build ran after browser completion to preserve served assets. | `artifacts/pr100-check.log` |
| Full browser suite | Passed, 62/62, zero skips, exit 0 (3.4 minutes), on independently recreated/migrated/seeded test database. | `artifacts/pr100-full-e2e.log`, `artifacts/pr100-full-reset.log` |
| Independent subagent review | No blocking findings in the final diff, including evidence documents; independently reran 35/35 component tests and verified all 101 manifest hashes. | `artifacts/pr100-independent-review-locator.log` |

Browser verification uses installed `/usr/bin/chromium` through an ignored local Playwright configuration, preserving repository assertions, routes, workers and timeouts. The pinned browser download was denied by network policy at `cdn.playwright.dev`; these results do not establish execution with Playwright's pinned Chromium. No production test route or network-delay workaround was added.

The UI-15 reference in the parent test specification now includes LOC-01–19. The existing O12 → UI-15 → E2E-11 mapping in `docs/specs/traceability.md` remains valid. README installation/runtime guidance was cross-checked and requires no change. The LF-normalized source manifest was refreshed and verified across 101 paths, including the essential route wrapper.

Hosted CI on the new HEAD and independent teammate approval remain pending. Production Cloud Scheduler provisioning/live invocation and the historical GitGuardian alert disposition remain separate release/security verification gates; this bounded lifecycle fix does not establish those outcomes. Usage-window balance/reset and scheduling APIs are unavailable in this session, so no quota-triggered continuation automation was created or claimed.


### Hosted verification follow-up: test transition synchronization

The first pull-request workflow on `de4c47e` failed at the web-test step, while its same-HEAD push workflow passed that step. GitHub Actions logs/artifacts were inaccessible under the current Cloud network policy (`results-receiver.actions.githubusercontent.com` and `productionresultssa9.blob.core.windows.net` denied). Exact CI command reproduction locally passed 423/423 (`artifacts/pr100-ci-local-web.log`); this does not identify the hosted failure's cause.

Independent shuffled execution reproduced a concrete LOC-18 test timing issue (seed 404): the assertion expected an aborted signal immediately after observing router `loading`, but RouterProvider had not yet committed that transition and run the layout cancellation. The failing run is retained in `artifacts/pr100-review-shuffle-404.log` (34 passed, 1 failed). A repeat passed, confirming the observed failure is scheduling-sensitive. Other pre-fix reruns also passed and are not red evidence.

The follow-up changes only test synchronization: wait for actual committed cancellation before resolving delayed responses, and wait for the complete expected second correction destination. Existing destination, cancellation, state, exact UUID and budget assertions remain; no timeout increases, sleeps, production changes or disabled assertions. The source manifest was refreshed for the test change. The earlier full application/integration/browser results still cover the unchanged production bytes. Focused shuffled reruns, exact full CI web command, typecheck/lint and independent review are recorded below when complete. Hosted verification is rerun on the follow-up HEAD; prior failures remain historical evidence rather than being presented as a pass.

- Implementation-agent shuffled focused reruns: seeds 401–405 each passed 35/35, zero skips (`artifacts/pr100-locator-race-green-{seed}.log`).
- Exact full CI web command after synchronization fix: passed 423/423 across 43 files, exit 0 (`artifacts/pr100-ci-local-web-fixed.log` and JUnit XML).
- Full typecheck and lint passed, exit 0 (`artifacts/pr100-locator-race-typecheck.log`, `artifacts/pr100-locator-race-lint.log`); whitespace and all 101 LF-normalized manifest entries verified.
- Independent review found no blockers in the follow-up diff; eight independent `CI=true` shuffled focused runs (seeds 404, 704–710) each passed 35/35, 280 total test executions, exit 0 (`artifacts/pr100-review-fixed-shuffle-{seed}.log`).

## Inbox navigation review — 2026-12-04

Latest review: [PR #100 review, December 4](https://github.com/oangsa/approval-system/pull/100#pullrequestreview-6185810606). The local baseline is `471f0c98a17ba1ed5adeb106b243f88f9d2c2f23`. The supplied attachment reports passing hosted CI for `7a99160`; this is historical supplied evidence; that revision was absent from the original local baseline but has now been fetched for integration. Final revision hosted CI, teammate approval, and production scheduler/deployment gates remain pending.

Before the fix, `npx vitest run --project web apps/web/tests/components/notifications.test.tsx -t INBOX-NAV` exited 1: four failures and one pass, showing pending navigation was replaced by pagination correction. After the guard, the same command exited 0: five passed, 17 skipped. Earlier sandboxed attempts failed before collection due to a temporary cache rename error; escalated execution resolved it. Pre-merge inbox local verification was complete; integrated verification is pending.

The source correction passes actual router loading/submitting state from NotificationsRoute and defers only automatic pagination correction. Returning to idle re-evaluates the existing query/filter/loading checks. The inbox fix changed no escalation, API, migration, scheduler, or notification mutation behavior. The attachment's later escalation changes and LOC-16–19 tests were absent from the original inbox baseline, so the pre-merge results below do not certify them. They are now preserved in the integrated tree and checked separately in the integration section.

| Current local check | Actual result | Evidence |
| --- | --- | --- |
| INBOX-NAV baseline and correction | Before: 4 failed / 1 passed; after: 5 passed, 17 unrelated tests filtered out | Implementation-agent controlled data-router execution |
| Notifications and bell components | Passed 37/37, exit 0 | Implementation-agent focused execution |
| `npm run test:web -- --maxWorkers=2` | Passed 410/410 across 43 files, exit 0 | `artifacts/issue15-inbox-web.log` |
| `npm run test:api` | Passed 323/323 across 41 files, exit 0 | `artifacts/issue15-inbox-api.log` |
| `npm run test:contracts` | Passed 70/70 across 13 files, exit 0 | `artifacts/issue15-inbox-contracts.log` |
| `npm run typecheck` | Passed, exit 0 | `artifacts/issue15-inbox-typecheck.log` |
| `npm run lint` | Passed after test formatting correction, exit 0 | `artifacts/issue15-inbox-lint.log` |
| `npm run build` | Passed, exit 0 | `artifacts/issue15-inbox-build.log` |
| `npm run test:release` with installed Git Bash | Passed 14/14, exit 0 | `artifacts/issue15-inbox-release.log` |
| Fresh migrations and seed, PostgreSQL integration with `RUN_BUILT_HTTP_SMOKE=1` | Passed 314/314 across 30 files, zero skips, exit 0 | `artifacts/issue15-inbox-migrate.log`, `issue15-inbox-seed.log`, `issue15-inbox-integration.log` |
| `npm run test:e2e` | Passed 62/62, zero skips, exit 0, against a freshly recreated task-owned database; includes feature E2E-11/E2E-15 | `artifacts/issue15-inbox-e2e.log` |
| LF-normalized source manifest | Verified 100/100 entries after final test whitespace cleanup | Three source/test hashes updated; all other entries matched |
| Independent bounded agent review | No actionable findings in this fix | Static review of source, callers, tests and documentation; no independent test execution |

Recovery ledger: initial sandboxed database clients could not connect; a tool-approved PostgreSQL process outside the sandbox made the newly created loopback cluster accessible. Only this task's `workflow_test` database at port 55435 was recreated between integration and browser runs. The first implementation agent's lint run found 24 brace-style errors in new test callbacks. A fresh implementation agent retained the passing behavior and corrected brace style with higher reasoning effort; the orchestrator normalized indentation and trailing whitespace afterward. These final test edits change whitespace only. Full lint passed, and a final file-specific lint check verifies the cleanup. The exact user prompt ends with a space, preserved in append-only ai_use.md; `git diff --check` reports that required prompt whitespace, while the source diff is clean. No tests, assertions, timeouts or skips were weakened.

Pre-merge checkpoint: approved plan `pr100-inbox-navigation` revision 1 is in [inbox-navigation-fix-plan.md](inbox-navigation-fix-plan.md). B01, NB01 and NB02 implementation/documentation and local verification are complete. Application checks total 803 passing tests, with 314 PostgreSQL integration tests, 62 browser tests and 14 release tests also passing. Full `npm run test:e2e` includes the requested feature suite, so it was not redundantly run separately. No dependency install, Docker image build or separate initialization suite was run for this client-only change. At that checkpoint no commit, push, review request, merge or deployment had been performed. Final published-revision hosted CI, renewed teammate approval and production scheduler/deployment verification remain external gates.

Subsequent packaging authorization: the owner requested “commit push ”. The verified changes are being packaged into separate `fix(notifications)` and `docs(notifications)` commits for the existing feature branch and PR #100. This does not certify hosted CI or authorize a merge/deployment.

## Integration of remote escalation remediation — 2026-12-04

The first push of local commits `0e92850` and `9f3b072` was rejected because the remote contained newer work. The remote `7a99160` escalation remediation has now been fetched and integrated without rewriting either history. The original inbox baseline did not contain that revision. Earlier application, PostgreSQL, browser and release counts above describe their respective pre-merge trees. Local integrated checks below passed; hosted CI, teammate review and release gates remain pending.

Focused merged notification and bell tests passed 55/55 across two files using workspace-local TEMP and TMP. An initial run failed before test collection because the sandbox temporary cache rename returned UNKNOWN; rerunning with workspace-local temporary storage passed.

| Integrated check | Actual result | Evidence |
| --- | --- | --- |
| `npm run test:web -- --maxWorkers=2` | Passed 428/428 across 43 files, exit 0 | `artifacts/issue15-inbox-merged-web.log` |
| `npm run typecheck` | Passed, exit 0 | `artifacts/issue15-inbox-merged-typecheck.log` |
| `npm run lint` | Passed, exit 0 | `artifacts/issue15-inbox-merged-lint.log` |
| `npm run build` | Passed, exit 0 | `artifacts/issue15-inbox-merged-build.log` |
| `npm run test:e2e -- e2e/notifications-sla-escalation.spec.ts` | Passed E2E-11 and E2E-15, 2/2, exit 0, on fresh task-owned fixtures | `artifacts/issue15-inbox-merged-e2e.log` |
| Independent merge-resolution review | No source/test findings; both regression sets and AI record histories retained; reported stale historical wording corrected | Static review of integrated tree against both parents |
| Source manifest | Verified 101/101 LF-normalized entries | Preserves the remote manifest scope and integrated source/test hashes |

The escalation implementation and its browser test match remote `7a99160` exactly; the inbox guard remains intact. No backend, contract, migration or release-script code changed during integration, so their earlier passing checks were retained as historical evidence rather than repeated. The full browser suite was not repeated after integration; the changed feature suite passed. Only required verbatim prompt whitespace remains in ai_use.md. The task-created PostgreSQL cluster was stopped afterward. The merge is ready for the authorized feature-branch push; no PR merge, deployment or review request is included.

## Hosted browser CI remediation — 2026-12-04

Baseline `24f1f2bba92c7546b420305af8b428f867238ab2` was pushed successfully. Direct GitHub job inspection found [PR verification 47353682069](https://github.com/oangsa/approval-system/actions/runs/47353682069) passed every step, while [push verification 47353667392](https://github.com/oangsa/approval-system/actions/runs/47353667392) passed all checks except browser verification (61 passed / one failed). B04 in `e2e/draft-withdraw.spec.ts:427` used a broad `getByRole("status")` while two legitimate attachment-loading status elements were visible. Exact diagnostic excerpt: `artifacts/issue15-ci-push-failure-excerpt.log`.

Approved plan `pr100-draft-save-ci`, revision 1: first hold the real attachment-list response entering B04's post-reload review step and reproduce the original locator's strict-mode failure. Only after that failure, target actual Draft saved status text in this file's success assertions; retain refresh-in-flight coverage, every migration/reload assertion and exact persisted DTO equality. No product change, arbitrary sleeps, retries or timeout increases. Implementation owns only `e2e/draft-withdraw.spec.ts`; parent owns fresh browser fixtures, documentation, independent review, any evidence-backed follow-up planning, scoped commits, push and renewed teammate review request.

Controlled reproduction: the first implementation agent added the real-response hold, but its sandboxed browser invocation stalled before launching tests and was stopped. That attempt is not a test failure/pass. The orchestrator reran B04 with the necessary process/loopback access; it exited 1 at the original broad status assertion with exactly the same two-element strict-mode violation as CI. Evidence: `artifacts/issue15-b04-red-escalated.log` and preserved `artifacts/issue15-b04-red-trace.zip`. No assertion was changed before establishing this red result. This was an environment blocker, not a model-capability failure.

Approved replacement plan `pr100-draft-save-ci`, revision 2, preserves the verified response-hold harness and updates the execution prerequisite to tool-approved browser process/loopback access. It targets all ten positive Draft saved assertions in this test file, retains their text assertion, and adds explicit save-success/refresh-status coexistence before response release. The first harness raw SHA-256 was `717a8e0f3caf4ea55b8bcc577b43acefd86a87a28430b12176a25740edcc01f0`.

Checkpoint: hosted failure, source trace and controlled runtime reproduction established; fresh implementation agent is executing revision 2 without a model upgrade. Newly reset chat-owned database at loopback port 55435 is migrated and seeded. Next: verify green, obtain fresh independent review and plan/fix any findings, run final checks, commit/push and re-request review. User explicitly authorized these publication actions. Final new-revision hosted CI and teammate approval remain pending.

The corrected draft/withdraw browser file passed 12/12, exit 0 (`artifacts/issue15-ci-draft-green.log`), including B04's actual save success while the real attachment response remains held. A fresh review agent inspected the complete change, underlying save/attachment paths and existing inbox navigation protection, finding no actionable defects. No follow-up fix packet was needed. The reviewer inspected evidence but did not independently execute tests.

Test-only source identity: `e2e/draft-withdraw.spec.ts` LF-normalized SHA-256 `750520a55e8ae9e8d79e18b5c6f8d0c4a9e1f7086755bf5c09e5ad2931289fd1`. This test is outside the existing Issue #15 source manifest, whose established 101-file scope remains unchanged and verifies 101/101. Final full browser verification is running after recreating only this chat's task-owned `workflow_test` database at port 55435; static checks are also in progress.

Static checks passed: `npm run typecheck`, `npm run lint`, and scoped `git diff --check` all exited 0 (`artifacts/issue15-ci-typecheck.log`, `issue15-ci-lint.log`, `issue15-ci-diff-check.log`). The full browser run exited 1 with 61 passed / one failed (`artifacts/issue15-ci-full-e2e.log`). B04 passed; the failure was the unchanged mobile withdrawal test during its initial login. Its trace records a failed JavaScript module request (`languagePreference-Btpu-glX.js`, `net::ERR_NO_BUFFER_SPACE`), with the SSR sign-in button remaining disabled before hydration and no login POST. This does not establish OS resource exhaustion or a product regression. The failed trace, error context and report are preserved as `artifacts/issue15-ci-resource-failure-trace.zip`, `issue15-ci-resource-failure-context.md`, and `issue15-ci-full-browser-report.html`.

A fresh read-only diagnosis verified that login, root/module imports, the mobile test and browser configuration are unchanged by this patch. Its recovery plan `issue15-browser-verification-recovery`, revision 1, recommended one affected-test invocation in a fresh browser using unchanged limits, preserving the failed full-run result. That targeted recovery passed 1/1, exit 0, on fresh task-owned fixtures (`artifacts/issue15-ci-resource-recovery.log`). This is targeted recovery evidence, not a passing full-suite rerun. No source change was made for the separate observed loading failure.

Final local checkpoint: the test-only locator correction and controlled regression are complete and independently reviewed with no findings. Changed tracked files are `e2e/draft-withdraw.spec.ts`, this verification record and append-only `ai_use.md`. The source manifest remains unchanged and valid. No product code, dependencies, workflow limits, retries or test skips changed. Local results are 12/12 scoped browser, typecheck/lint passed, full browser 61/62 with the preserved resource-load failure, and isolated recovery 1/1. The next authorized actions are a scoped commit, normal feature-branch push, complete hosted CI verification and renewed review request to @oangsa. Teammate approval and release gates remain separate.
