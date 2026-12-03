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
