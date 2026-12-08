# Issue #14 verification evidence

**Version:** 1.1.0 — December 1 review follow-up; includes the owner-approved November 30 delegation idempotency amendment.

The published baseline is c218c287d4ee45d4db6d575fd9a193cb7345254d. Its GitHub Verification run completed successfully. The December 1 review identified remaining B01/B05/B06/B07 test and documentation work and marked B02/B03/B04 resolved. Review acceptance and the historical D01 approval-record question remain open. Results below are dated historical runs unless explicitly identified as the December 1 local follow-up. [Baseline CI](https://github.com/oangsa/approval-system/actions/runs/46394243731) · [Published Issue #14 evidence](https://github.com/oangsa/approval-system/issues/14#issuecomment-7281396166) · [December 1 review](https://github.com/oangsa/approval-system/pull/98#pullrequestreview-6124526495)

## Original November 30 local verification


Implemented O07/O08/O15 and the supporting Issue #13 persisted-delegation handoff on `feature/14-reviewer-reassignment-delegation-bulk`. Base commit: `44d7c39f30554ad9f6dd0fac9e9d98e1df229ff4`; verified source and tests are now committed through `bae78a4303b2a447c9e22c7aae118f1b1dc9898e`. The owner authorized scoped commits, feature-branch push and a PR to `sprint-3-staging`; publication status is recorded below. [Original implementation manifest](source-manifest.sha256) records the original changed source/configuration/migration/test files. Later review commits supersede affected hashes, so this historical manifest does not verify the current tree. Existing assistance records were preserved. The owner-requested external reference removal in `docs/features/ui-refinement/spec.md` is separate documentation scope.

## Environment and actual results

Linux; Node.js `v24.18.1`; npm `11.16.0`; PostgreSQL 17 (`postgres:17-alpine`) in the repository's disposable loopback `workflow_test` database, protected by existing test-target guards. Vitest 4.1.10; Playwright 1.60.0 / headless Chromium. No production data, schema migration, cloud resource or deployment was changed.

| Command | Actual result |
| --- | --- |
| `npm run db:test:up` | PASS; only repository disposable test container |
| `NODE_ENV=test npm run db:test:migrate` | PASS from empty database, migrations `0000`–`0019` |
| `NODE_ENV=test npm run db:test:seed` | PASS on fresh browser-test database |
| `npm run typecheck` | PASS, all workspaces plus root |
| `npm run lint` | PASS |
| `npm run test:api` | PASS, 34 files / 282 tests |
| `npm run test:contracts` | PASS, 12 files / 67 tests |
| `npm run test:web -- --maxWorkers=2 --testTimeout=15000` | PASS, 34 files / 334 tests |
| `NODE_ENV=test RUN_BUILT_HTTP_SMOKE=1 npm run test:integration` | PASS, 23 files / 268 tests, **0 skipped**; includes built listener/restart cases |
| `NODE_ENV=test npm run test:e2e -- e2e/reviewer-management.spec.ts e2e/reviewer-queue.spec.ts e2e/approval-decisions.spec.ts` | PASS, 13 tests; all new journeys and directly affected existing browser regressions |
| `npm run build` | PASS, API, React Router client/SSR, shared contracts |
| `npm run test:release` | PASS, 14 tests outside sandbox for loopback proxy port |
| `git diff --check` | PASS |

The earlier ordinary PostgreSQL invocation passed 265 tests with the two existing `RUN_BUILT_HTTP_SMOKE` skips. The final invocation above explicitly enabled those checks and added lock-wait expiry coverage, passing all268 without skips. This is local evidence; GitHub CI, production Docker images, full unrelated browser suites and live GCS were not rerun for this slice. DEL-PG-01 uses real PostgreSQL delegation/assignment/attachment metadata and actual HTTP with the existing in-memory private-object adapter for binary bytes; this is authorization verification, not a new claim of live GCS validation.

## Acceptance and traceability evidence

- RDB-AC-01/02/03/10: strict routing DTO/filter/paging contracts, HTTP role denial, deadline/slot/version preservation, immutable old/new reviewer/reason/actor events, replay conflict and original-reviewer/activation races. Admin browser journey records no confidential request GET.
- RDB-AC-04/05/06/07: UTC start-inclusive/end-exclusive state, dynamic eligible future vs explicit task scope, self/requester/disabled/foreign/inherited-scope denial, owner/admin versioned revoke, authoritative grantor-role changes, multiple grants, original/delegate contention and actual actor/acting-for/delegation evidence. A real workflow-lock wait outlives a grant and proves eligibility is rechecked after waiting.
- RDB-AC-08 / **DEL-PG-01 PASS**: `apps/api/tests/postgres/delegationAccess.test.ts` exercises real persisted grants through both access-context paths and existing HTTP services: valid GET/POST comments, attachment list and binary download; future/expired/revoked/out-of-scope/reassigned grants return safe404; independent ownership or another current slot remains valid; delegation never grants upload/delete; administrator-only and historical-only privacy remain enforced. Completed delegates retain only their explicitly handled revision, not current comments/files.
- RDB-AC-09: ordered mixed bulk outcomes, independent transactions through DecisionService, same-key concurrent/restart replay, changed-payload conflicts, interrupted-batch recovery and immutable previous results; exactly one vote. Shared contract tests enforce distinct IDs and max25.
- RDB-AC-11/12: delegation create/revoke, routing-only reassignment/stale reviewer, bulk mixed outcomes/replay/refreshed retry, protected-route reload bootstrap and public SSR privacy. Existing reviewer desktop/mobile, filter navigation and keyboard decision regressions also pass. Shared dialog focus management is retained.

Visual inspection: `artifacts/playwright/results/reviewer-management-E2E-07-daa45-and-stale-original-reviewer-chromium/routing-mobile.png` and `artifacts/playwright/results/reviewer-management-E2E-09-c8569-refreshed-failure-selection-chromium/bulk-partial-results.png` show readable neutral layouts and actual partial results. Mobile overflow assertion passes at390px. These are local ignored artifacts, not published repository assets.

Established first-stage deadlines and WAITING activation/reassignment serialization are checked without resetting dueAt. O12/O13 scheduler/reminder/default-clock ownership remains separate; these results do not claim completion of that feature slice. New screens follow the existing application's language/theme infrastructure; this slice does not implement the separately owned global localization/theme system.

## D01 audit and remaining gates

[Named D01 deferral request](https://github.com/oangsa/approval-system/pull/97#issuecomment-7253819373) precedes [review approval saying LGTM](https://github.com/oangsa/approval-system/pull/97#pullrequestreview-6107406435). No review explicitly naming D01 was found; do not invent one. This implementation completes persisted integration and DEL-PG-01 instead of relying on a further deferral. Issue #13 AC/STS/SDS/verification and global test/traceability now point to this evidence.

The owner explicitly authorized scoped commits, push and a feature PR to `sprint-3-staging`. Implementation commits are prepared; independent @kittipichcha review, reviewed promotion to `dev`, then release-reviewed `main` remain pending. No merge or deployment is authorized or performed. The integrated persisted authorization changes and their tests must accompany promotion before dev.

## Diagnostic ledger

Debug ledger: initial DEL HTTP run passed eight access cases but static admin search returned500 instead of403. Temporary stack probe located dereference of absent Elysia params on a static route before schema/service execution; service authorization itself passed direct real-PG tests, ruling out the policy/schema hypotheses. Handler now tolerates absent params for static routes; probe removed. Final regression rerun passes as recorded above.

Regression ledger: full-PG run found decision timeline joins projecting original decisions as null after nullable acting-for columns were placed first in Drizzle table declaration. Votes/audit rows existed and delegated decisions with nonnull acting-for fields were unaffected. Traced node_modules/drizzle-orm/utils.js mapResultRow: nested left-join nullification uses the first column. Moved new nullable columns after primary slot identity, fixing all consumers at the schema declaration rather than patching each query. Existing decision/history assertions remain unchanged. Updated migration inventory and migrator object-count expectations for the four intentional tables/two guard functions.

Browser ledger: first E2E run exposed missing /delegations in SessionProvider protected-route bootstrap list. Trace also showed the new test helper navigating before login POST completed (busy button changed its label). Added the new protected path and changed helper to await successful dashboard navigation; rerun includes direct reload of /delegations. Initial browser run interrupted after diagnostic capture to avoid repeating stale-build timeouts.

Additional verification recovery: parallel workspace/Playwright builds briefly removed the SSR entry during browser startup; reran sequentially after the build completed. Initial legacy browser runs against a database modified by full integration tests hit configuration409 conflicts; a fresh disposable database and seed produced the final13/13 passing result. Release proxy check initially failed under sandbox loopback restrictions; outside-sandbox rerun passed14/14. No tests were removed, weakened or newly skipped.

## External issue evidence publication

A requested evidence-post attempt to Issue #14 was rejected by automatic approval review because it considered coding authorization insufficient for external publication of the uncommitted implementation report. No GitHub comment was posted; no workaround was attempted. The reviewable [issue-comment draft](issue-comment.md) is saved locally and requires explicit user approval before posting. Implementation, local evidence and source checksums are complete. A later owner request explicitly authorizes commits, push and PR creation; that authorization is used for the feature PR, without retrying the earlier rejected standalone issue comment.

## Authorized feature PR publication — 2026-11-30

At the owner's explicit request, ten scoped commits were pushed to `feature/14-reviewer-reassignment-delegation-bulk` and [PR #98](https://github.com/oangsa/approval-system/pull/98) was opened against `sprint-3-staging` at initial head `7e1c5ce0a7bbeab190f51ca8913d0f80580adc38`. Independent review was requested from @kittipichcha; PR author is @oangsa. All66 committed source/configuration/migration/test files match the previously passing manifest; publication adds no product changes. This subsequent documentation commit records the actual publication result. GitHub CI and teammate review remain pending; no merge, staging/dev/main promotion or deployment was performed. The earlier standalone Issue #14 comment was not retried.

## PR #98 review follow-up — 2026-11-30

Verified locally from parent head `52f6c5fc6818014b8add41c57160a8e981b5b97c`.

- B01 static defensive review restricts former-authority conflicts to persisted assignment events naming the caller as the former direct reviewer. Historical grant existence cannot prove former delegate eligibility. Other callers retain the safe NOT_FOUND fallback. This conservative choice returns NOT_FOUND for former delegates when valid historical authority cannot be established. No live authorization requests or vulnerability reproduction were used.
- B02 query refresh no longer owns the bulk confirmation or operation lifetime. The confirmed tasks, versions and labels survive refresh, pending completion and ambiguous-failure recovery. The existing mutation attempt retains its payload-derived key across recovery. Account/generation changes remount the panel and ignore late results.
- B04 admin desktop/mobile routing summaries and reassignment dialog show task version. Queue rows explicitly show direct assignment or the original reviewer for delegated work.
- B05 both serialized activation/reassignment orderings assert task/request version progression, final reviewer, ACTIVE stage, exact slot identities, one first-stage vote, no second-stage vote, assignment audit cardinality, one decision audit and one activation outbox event. The existing independent-connection concurrent race remains covered.

Actual checks on this change all passed.
- `npm run typecheck`
- `npm run lint`
- `npm run test:web` — 34 files, 335 tests. Includes the ReviewQueuePage focus-refresh/account-switch entry point and bulk confirmation/recovery/result checks.
- `npm run build` — all workspaces.
- Disposable PostgreSQL 19 on 127.0.0.1:35698/workflow_test, with DATABASE_URL and PGPORT removed and the repository test-target guard active. Migrations and test seed applied. `npm run test:integration --workspace @workflow/api -- tests/postgres/reviewerManagement.test.ts -t 'second stage activation|reassignment versus vote'` — 3 passed, 10 unselected. These cover benign workflow concurrency only.

No browser E2E run, full PostgreSQL suite, or new CI result was verified for this follow-up. Previous evidence above describes its original commits. GitHub PR #98 remained open with Changes requested. Remote branch head was still the parent SHA above. Git dry-run push failed because no HTTPS Git username was configured, so publication is blocked.

B03 remains open. Identical delegation bodies cannot distinguish a retry from a separately intended grant under the current creation contract. A durable retry identity requires an approved API amendment. Proposed addition is required `Idempotency-Key: <UUID>` on POST /api/v1/delegations, with the existing request body and 201 DelegationDTO unchanged. Persist actor ID, canonical method/path scope, key, semantic body hash, accepted response and grant ID under a unique actor/scope/key constraint. Insert the grant, its audit and accepted response in one transaction. Same key/body replays that response; changed body returns 409 IDEMPOTENCY_CONFLICT. This proposal has not been implemented and needs owner approval.

B06 local verification is recorded here. External issue evidence and PR-description synchronization remain pending under the current publication restriction.

## B03 approved amendment verification — 2026-11-30

Owner approval at 09:22:17 UTC authorizes requiring a UUID Idempotency-Key on POST /api/v1/delegations. B03 is implemented locally with existing body and 201 DelegationDTO. The shared assignment response table already has the required JSONB column, primary key and immutable-history protection. Only its TypeScript response union changes, so no SQL migration is required.

Creation serializes authenticated actor/operation/key using a transaction advisory lock. The semantic hash canonicalizes UTC instants and treats explicit task scope as a set. The grant, audit and accepted response commit together. Current actor/Reviewer checks run before replay. Replays return the original accepted response after later revocation, and changed bodies return IDEMPOTENCY_CONFLICT. The form captures the normalized payload and UUID on submission, freezes fields through ambiguous recovery, reuses both on Retry creation, allows correction after definite rejection, and resets across account/session changes.

Verified base mapping before publication
- Remote feature branch commit 911f1c096adbbdc4d6936a81a2ee09210681983f.
- Existing local parent acdea3f3645c97fe9b7646fb91c6bcd09a82d0fc.
- Both trees exactly 85b2dd39ca82588662c942968eb4f4a85795deca, confirmed by git fetch and tree comparison. Their commit ancestry differs because the parent published through the authorized connector.

Actual results
- npm run typecheck passed.
- npm run lint passed.
- npm run test:web passed 36 files and 339 tests.
- npm run test:api passed 34 files and 282 tests.
- npm run build passed all workspaces.
- With DATABASE_URL/PGPORT removed, NODE_ENV=test and TEST_DATABASE_URL pointing only to 127.0.0.1:35698/workflow_test, the repository's test-target guard accepted the disposable PostgreSQL 19 database.
- npm run test:integration --workspace @workflow/api -- tests/postgres/reviewerManagement.test.ts tests/postgres/delegationAccess.test.ts -t 'delegation creation|authenticated routes|audited reassignment' passed 4 tests across 2 files, with 21 unselected.
- Coverage includes concurrent identical creation, reordered explicit scope, different-body conflict, replay through a new service/unit of work after revocation, actor isolation, new intentional operation keys, and rollback of grant/audit/reply. HTTP coverage verifies missing/invalid headers, 201 replay and 409 conflict. The actual DelegationsPage entry point covers original-payload/key recovery, new-operation keys, definite validation correction and ignoring old-account completion. Transport and OpenAPI tests verify the header contract.

No browser E2E, full PostgreSQL suite or new CI result was verified for this amendment. Earlier results retain their original scope. PR #98 was rechecked open on the named feature branch. CLI GitHub authentication remains unavailable. Local commits must be published by the parent onto the current remote commit after repeating the head/tree comparison. B06 external evidence is still pending.

## Delegation creation browser preflight correction — 2026-11-30

The B03 client sends the required Idempotency-Key header to POST /api/v1/delegations. The CORS preflight allowlist omitted that creation endpoint, so a browser stopped before sending the POST. The correction permits that header only for the exact creation pathname and POST method under the existing trusted-origin allowlist.

The new delegationCors integration test checks a normal browser preflight from the trusted frontend to the distinct API origin. It verifies the exact allowed origin, credentials, headers and existing method list, and requires FORBIDDEN for unrelated delegation paths, trailing slash, other methods or an untrusted origin.

Actual local verification all passed
- npm run typecheck.
- npm run lint.
- npm run test:api — 35 files and 284 tests.
- Targeted delegationCors regression — 2 tests, including a final rerun with explicit FORBIDDEN assertions.
- Chromium E2E-07 — 1 passed in 17.8 seconds.
- Complete Chromium suite — 58 passed in 1.9 minutes, including E2E-07 again.
- Playwright rebuilt the API and web workspaces for each browser run.

The browser runs used fresh disposable PostgreSQL 19 data under /tmp/pr98-cors-data at 127.0.0.1:35699/workflow_test after migrations and test seed. DATABASE_URL and PGPORT were removed from the invoking environment, and the repository test-target guard was active. Playwright supplied only that test URL to its local API server. Web origin was http://127.0.0.1:14173 and API origin was http://127.0.0.1:14174.

Browser setup recovery used an ignored temporary Playwright config with explicit repository working directories and executablePath. The Playwright CDN returned HTTP 403 and the installed Chromium wrapper pointed to a missing binary. The exact matching Chrome for Testing 148.0.7778.96 headless shell was downloaded from Google's official storage endpoint. Browser assertions, timeouts, retries, servers, origins and test selection remained the repository settings, with the first run selecting E2E-07 and the final run selecting the full Chromium suite.

Fetched remote commit 0a4f769b7d1cd37c72f4a8e2eb17a56176eadc05 and local parent f45113941a86415d8b6539465bad9164f6f8973c have the identical tree 59bb56561612e7268a9b3c821a907e977201b9a7. PR #98 remained open on feature/14-reviewer-reassignment-delegation-bulk. CLI Git credentials remain unavailable and ancestry differs from connector-published history, so the local fix is prepared for parent publication after another remote-head/tree check. A new hosted CI result remains pending publication. B06 external evidence remains pending.


## December 1 tests and repository documentation follow-up

The owner authorized tests and repository documentation in response to the COMMENTED review submitted by @kittipichcha at 2026-12-01 03:14:05 UTC. B02/B03/B04 are resolved in that review. B01/B05/B06/B07 are addressed locally by the following evidence, with acceptance awaiting review.

- B01 formal decisions now have synthetic real-PostgreSQL HTTP regressions for future, expired, revoked, out-of-scope and reassigned delegation states. Denials require 404 NOT_FOUND and exact preservation of request/cycle/stage/slot, votes, audit, outbox and decision replies. A former direct reviewer requires 409 APPROVAL_TASK_STALE with unchanged state. A currently valid delegate receives 201 and exactly one actor/acting-for/delegation-attributed vote.
- B05 actual independent-connection races enumerate valid assignment/vote outcomes. Future-stage correction requires stage-one decision success and activation, even when the correction loses the version race. Assertions cover slot identities/count, reviewer, task/request versions, original deadline, stage state/activation, votes, assignment evidence and exact decision/transition audit/outbox counts. The direct/delegate vote race also verifies final state, winning actor context and audit cardinality. Both sequential activation order tests remain.
- B07 uses the real Drizzle migrator in a newly generated isolated database on the disposable test cluster. It installs through 0017, populates entirely synthetic workflow data including approved/actionable/waiting slots, then applies 0018/0019. It compares preserved legacy workflow/users/items/decisions/audit/outbox, null legacy acting-for context and exact timestamp backfill as UTC instants. Controlled division-by-zero failures occur only in temporary migration copies, require SQLSTATE 22012, and prove transaction rollback, unchanged journal/state and successful retry. Repeated completed migration is a no-op. Existing runtime-grants and migrator-ownership scripts are applied with isolated role/database names, checking intended column/table/schema privileges and ownership.
- B06 repository verification, SDS, STS and definition-of-done now identify the approved delegation retry amendment, current published baseline and remaining review gates. The existing Issue #14 evidence is linked above. External issue records, PR description and historical D01 approval records were not changed.

Actual local checks on this follow-up all passed
- npm run typecheck and npm run lint.
- npm test — 83 files, 690 tests.
- npm run build --workspace @workflow/api.
- Three affected PostgreSQL suites — 28 tests, no skips.
- Full npm run test:integration with RUN_BUILT_HTTP_SMOKE=1 — 24 files, 275 tests, no skips.

The disposable clusters used PostgreSQL 17.7 on loopback. The final full run used 127.0.0.1:35702/workflow_test with the CI fixture role workflow_test, fresh migrations and synthetic seed, NODE_ENV=test and the repository target guard. DATABASE_URL and PGPORT were removed from the invoking environment. The populated legacy test creates separate random-named databases, connections and roles only on that guarded cluster, then removes them and its temporary migration folder.

Diagnostic history is retained. Initial legacy-fixture runs exposed JSON parameter binding and timestamp representation differences in the test harness; the fixture now binds JSON text as JSONB and compares UTC instants. The first broader run passed 274/275 but the existing migratorOwnership fixture expected cluster role workflow_test while the initial local cluster used agent. A new cluster initialized with the CI role passed 275/275. No tests were weakened or skipped, and no production behavior defect was identified by the completed runs.

Verified remote base c218c287d4ee45d4db6d575fd9a193cb7345254d and local parent ef6c9f8f495365614a2f78b143f2dd0c7563084c have identical tree a9adc630e8cf00a018e5cdc23eb94f433e369e42. CLI Git authentication remains unavailable and publication history differs, so local commits and a patch are prepared for parent publication after a fresh head/tree check.

New hosted CI, independent acceptance and a new browser run were not verified for this tests/documentation-only follow-up. The successful hosted baseline remains c218c28. The historical D01 approval-record question remains an external decision.
