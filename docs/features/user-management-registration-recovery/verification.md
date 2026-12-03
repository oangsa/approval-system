# Issue #16 verification

Local verification record, 2026-12-02. Exact staging base b4ceadbc65f78298cefd43fa2087075f84c5123b on feature/16-admin-users-registration-recovery. Feature contracts, SDS, numbered acceptance criteria, STS and DoD were versioned before implementation in 3834eba and 54c645e. No hosted CI pass, independent review, PR creation or deployment is claimed for this slice.

Dependency inspection confirmed existing authoritative identity/session/authVersion guards from #1 and policy/assignment/budget/trusted-department submission behavior from #9. The real browser journey and PostgreSQL tests exercise those integrations, including draft creation without department, administrator assignment, revocation of the old identity and successful departmental submission after signing in again. Submitted request department snapshots remain unchanged after department rename.

The read-version gap uses a quoted numeric ETag response header on individual editable user/department resources. The trusted frontend can read that metadata and submit frozen expectedVersion fields. JSON DTOs remain UserSummary/DepartmentSummary. No owner-approved JSON DTO amendment is assumed.

## Local evidence

Node 24.22.3, npm 11.19.1, PostgreSQL 17.7 and Playwright 1.60.0 with matching Chrome for Testing 148.0.7778.96. PostgreSQL instances are disposable TCP-only loopback clusters with synthetic workflow_test fixtures, distinct from development and production. Integration helpers reject non-loopback targets and any database other than workflow_test. Account and migration cases additionally create/drop isolated synthetic databases. Browser web/API use distinct loopback origins 127.0.0.1:17173 and 127.0.0.1:17174.

| Check | Actual result |
| --- | --- |
| npm run typecheck | Passed for all workspaces and root |
| npm run lint | Passed |
| npm test | 86 files, 697 tests passed |
| npm run test:release | 14 tests passed |
| npm run build | All workspaces passed |
| Fresh migrations and npm run test:initialization | 1 test passed before synthetic seed |
| Full real PostgreSQL suite, RUN_BUILT_HTTP_SMOKE=1 | 25 files, 286 tests passed |
| Full Chromium suite | 59 tests passed, including E2E-10 |
| Final E2E-10 after validation-only filter tightening | 1 test passed |
| git diff --check, staged diff check | Passed for reviewed source; checked again at final handoff |

The complete Chromium suite preceded the final shared-filter validation narrowing. Final E2E-10 and PostgreSQL reruns validate that narrowed contract. The 11 account PostgreSQL tests were also rerun after changing length assertions to report numeric counts instead of secret arrays. Browser instrumentation for E2E-10 disables traces, video and screenshots because the test handles newly generated synthetic recovery proofs. Secret-bearing assertions use booleans/counts or redacted failure messages. The full browser suite retains existing desktop/mobile and regression checks. A development run of an existing ConditionBuilder UI test timed out during concurrent build/database/browser work; the unchanged test and all 697 ordinary tests passed in the final sequential run. No test timeout, route, security check or assertion was weakened.

## Acceptance traceability

| Acceptance | Evidence |
| --- | --- |
| UM-AC-01/02 | accountContracts, accounts PostgreSQL UM-PG-01, E2E-10 |
| UM-AC-03/04 | accounts PostgreSQL trusted membership/ETag/stale/history and role/activation cases; runtime/migrator privileges; E2E-10 administrator pages |
| UM-AC-05 | Independent-connection last-admin race, role/activation revocation, existing auth suites |
| UM-AC-06 | Concurrent HTTP recovery and assisted redemption; forced audit failure rollback/retry with unchanged password/proofs/sessions |
| UM-AC-07 | Regeneration, old-code rejection, password change and browser Settings flow |
| UM-AC-08/09 | Grant hash/replay/conflict/replacement/races, expired HTTP response, ordinary invalid-proof rate limits and preserved state |
| UM-AC-10/11 | One-time display acknowledgment/storage assertions, generation clearing and late-response handling, grant retry payload/key/account isolation, safe DTO/audit projections and E2E-10 |
| UM-AC-12 | Commands/results above and final commit handoff |

Migration 0020 is intentional. It adds numeric versions with default zero and a hashed proof/grant table. Populated synthetic legacy migration tests preserve existing records, verify empty new proof storage and zero version backfill, inject a migration failure to prove transactional rollback, then retry/reapply successfully. Updated runtime grants permit the required identity/proof operations while preserving no schema ownership, no email/proof-hash rewrites and no audit rewrites. Ownership and grants are tested separately from production.

## Limits and handoff

Independent real-world claimant verification remains an administrator procedure. The application records a redacted attestation outcome and does not verify identity itself. The established throttle remains process-local and requires the documented shared-store follow-up for multiple instances. New UI journeys use local Chromium desktop; the existing suite also covers mobile layouts, but no physical device or live claimant was tested. No real account, production database, deployment, external issue/PR evidence or secret rotation was used.

Use [the recovery runbook](recovery-runbook.md) for secure one-time handoff, expiry and verified replacement. Independent teammate review and normal staged promotion remain external gates. Publication status is recorded in the final handoff after checking the exact remote branch head.

## PR #99 required changes — 2026-12-02

This follow-up addresses only the owner's B01–B03 review of 4ee957cb0b3f97592058887db1091de76c0d4e1c. The prior blocker-only AI review missed these deviations; its result is not evidence that they satisfied the frozen contract.

Exact tested source commit: **05b6980271de675609cb934aae543cf219890ed5**. Source tree: **0c240482ed3f0731b02e1449ab94d672daf4d03c**. The final evidence commit changes documentation/assistance records only.

| Finding | Prepared fix commit | Verified tree |
| --- | --- | --- |
| B01 durable verification evidence | 9c982699fefc5f1b36103f938adb7f64d953b4ee | 9d4cadee65892f891a9e3337fd55d89131ecaebd |
| B02 department-name uniqueness | 53f093fc53360c4c36e1b7e269b1ad6a83659fc3 | 6141127910a1407b22adfadaf56b4e918242301d |
| B03 Administrator-only user reads | 05b6980271de675609cb934aae543cf219890ed5 | 0c240482ed3f0731b02e1449ab94d672daf4d03c |

B01 retains an explicit allowlist of verification attestation, recovery reason, grant ID and expiry in the existing durable audit record, with its actor, target and time. Grant issuance, user-version increment and audit insertion share one transaction. Accepted replay adds no audit and never redisplays the secret. Tests verify completeness, generated-secret/password exclusion and full rollback/retry after a synthetic audit failure. No automatic identity verification is added; the UI/runbook instruct administrators to keep credentials out of retained notes.

B02 adds migration 0021 and the departments_name_unique constraint on stored text names. Shared writes continue to trim names; no case-folding or new API field is introduced. Duplicate create/rename returns 409 CONFLICT through the existing unique-violation mapping. Concurrent create/rename accepts exactly one winner with strict ID, version and audit assertions. Necessary fixture-only changes give unrelated synthetic departments distinct names; all existing security and concurrency assertions remain intact. Existing IDs, snapshots and routing records are not rewritten.

B03 requires current Administrator authority for GET /users/:id, including self reads. Ordinary users retain GET /auth/me and permitted current-department GET /departments/:id. HTTP regressions verify both denial and allowed paths.

| Executed local check | Actual result |
| --- | --- |
| Typecheck and lint | Passed |
| All-workspace build | Passed |
| Ordinary suite including API/contracts | 86 files / 697 tests passed |
| Release checks | 14 passed |
| Complete real PostgreSQL suite, RUN_BUILT_HTTP_SMOKE=1 | 26 files / 292 tests passed |
| Account and migration finding-specific PostgreSQL cases | 2 files / 17 passed |
| API rerun on exact source commit 05b6980 | 36 files / 286 passed |
| Contract rerun on exact source commit 05b6980 | 12 files / 67 passed |
| Finding-specific PostgreSQL rerun on exact source commit 05b6980 | 2 files / 17 passed |
| Account-management E2E-10 through release proxy with restricted runtime DB role | 1 passed; repeated on exact source commit 05b6980 (23.4 seconds including local builds/startup) |

The full-check source was committed locally and transferred through the connected repository owner's GitHub account. Every prepared GitHub tree was compared with its locally verified tree. Commit metadata differs from local preparation commits; the tree hashes above are identical. The exact GitHub-prepared source commit was fetched, checked out and rechecked for API, contracts, finding-specific PostgreSQL and browser behavior before branch publication. Local runtime remains Node 24.22.3 / npm 11.19.1 / PostgreSQL 17.7 / Playwright 1.60.0 / Chromium 148.0.7778.96. All databases and data were disposable synthetic fixtures; issued-secret tracing, screenshots and video remain disabled for E2E-10.

Earlier development checks caught a test timestamp-property typo and lint whitespace/brace issues, which were corrected. An initial broad database run had 48 fixture failures because its old synthetic department labels violated the new uniqueness invariant; after making fixture names distinct, all 292 tests passed on recreated disposable data. No tests were removed, skipped or weakened.

**Migration owner-resolution caveat:** 0021 fails transactionally if pre-existing department rows have duplicate stored names. It never resolves them by renaming, deleting or merging rows. The migration test verifies refusal with unchanged rows/journal, explicit correction of synthetic fixture names and successful retry/reapplication with the same department IDs. Before production rollout, the owner must privately review and resolve any actual duplicate names explicitly. No production database was inspected or modified in this task.

The full browser suite was not rerun for this bounded follow-up; the account-management journey was rerun with the actual release proxy and restricted runtime role. No hosted CI pass or independent approval is claimed for these fixes. PR #99 must retain sprint-3-staging as its base. Publication is limited to a normal fast-forward of feature/16-admin-users-registration-recovery while its old head remains 4ee957cb0b3f97592058887db1091de76c0d4e1c. No merge, self-approval, review request, PR edit or deployment is included.

## PR #99 B04–B06 — 2026-12-03

This bounded follow-up starts at bae7c87a7ad15c47b102fbeb16e6f3e0ee101535 and preserves B01–B03. Exact rechecked source commit: **33a8c1d72d9e58fbbde5ddd081429c64121ebadb**. Source tree: **247dc1116603903d78b4b53aa36427aa1927a5bb**. The final evidence commit changes documentation/assistance records only.

| Finding | Prepared fix commit | Verified tree |
| --- | --- | --- |
| B04 session-cookie coordination | 3bae69e8ccd870e07916df0f3a3102dc429d3db8 | e916c9c01db416f997b4503159fdff92f8b856ae |
| B05 creation Location/OpenAPI | 587c88c592523f3cc286910e5e056a6e49800cf1 | 23ce82f14b88d9a2c50a275139adc636fe1c0f92 |
| B06 multi-field account search | 33a8c1d72d9e58fbbde5ddd081429c64121ebadb | 247dc1116603903d78b4b53aa36427aa1927a5bb |

B04 coordinates password change, recovery-code reset and administrator-grant redemption with the existing cookie queue. The queued network/body turn ends before refresh/retry can enqueue another turn, preserving authenticated retry without nested-queue deadlock. Token lookup and owner checks occur at dispatch; response ownership checks remain intact. Existing login/refresh/logout behavior is retained. Fifteen owned mocked tests verify expected refresh-to-account and account-to-login transitions, stale queued work, one refresh/retry, terminal failures, malformed/body/transport/HTTP error settlement and later-operation liveness. These are defensive positive state/error/liveness tests; no exploit or vulnerability reproduction is used.

B05 adds relative resource Location on admin user/department creation 201 responses and in their OpenAPI headers. DTO fields, quoted ETags, status codes and permissions remain unchanged. Real HTTP/PostgreSQL cases follow each Location's resource and compare the same DTO, while contract cases check both documented headers.

B06 accepts the frozen single/comma-separated email/displayName field selections. OR text predicates remain grouped under AND account filters. Real PostgreSQL cases cover both single fields, both field orders, combined role/active/department filters, a record matching both fields counted once, stable pagination and consistent totals. Shared schema cases reject unknown/repeated fields. The actual admin UI adds Email or display name as a search-field option; E2E-10 selects it before continuing the full account journey.

| Executed local check | Actual result |
| --- | --- |
| Typecheck, lint, all-workspace build | Passed |
| Ordinary suite including API/contracts/web | 87 files / 714 tests passed |
| Release checks | 14 passed |
| Complete real PostgreSQL suite, RUN_BUILT_HTTP_SMOKE=1 | 26 files / 294 tests passed |
| Account PostgreSQL cases | 1 file / 18 passed |
| Targeted cookie/HTTP/auth-service/account UI web cases | 4 files / 46 passed |
| API recheck on exact source 33a8c1d | 36 files / 288 passed |
| Contracts recheck on exact source 33a8c1d | 12 files / 67 passed |
| Targeted web recheck on exact source 33a8c1d | 4 files / 46 passed |
| Account PostgreSQL recheck on exact source 33a8c1d | 1 file / 18 passed |
| Account-management E2E-10 through release proxy and restricted runtime role | 1 passed; exact-source confirmation 1 passed on 33a8c1d (17.5 seconds including local builds/startup) |

All three prepared GitHub trees match the locally verified trees; GitHub commit metadata differs from local preparation commits. The source commit was fetched and checked out before its explicit rechecks. Environment remains Node 24.22.3, npm 11.19.1, PostgreSQL 17.7, Playwright 1.60.0 and Chromium 148.0.7778.96. All data is synthetic on guarded disposable loopback databases. E2E-10 still disables issued-secret traces/screenshots/video. B04's coordination evidence uses owned mocked fixtures, without claiming a browser reproduction of the review's source finding.

No extra migration, dependency, endpoint, redesign or unrelated edit is included. Migration 0021's owner-resolution caveat for pre-existing duplicate department names remains unchanged. The full browser suite was not rerun for this follow-up; account-management E2E covers the actual affected UI entry. No production, physical-device or hosted-CI/independent-approval result is claimed. Publication is limited to normal fast-forward of feature/16-admin-users-registration-recovery while its old head remains bae7c87a7ad15c47b102fbeb16e6f3e0ee101535. PR #99 retains sprint-3-staging; no merge, approval, review request, comment, PR/issue metadata edit or deployment is included.
