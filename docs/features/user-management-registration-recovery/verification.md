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
