# AI-use declaration

**Project:** Workflow and Approval System (`oangsa/approval-system`)
**Last updated:** 2026-11-12

## Tooling used

- **GitHub Copilot** (agent/assistant mode) was used throughout Sprint 1 work on Issue #1 (Authentication & Role Access) to draft planning documents, implementation code, automated tests, and documentation.
- Conventional editor assistance (completion, refactoring suggestions) was used for routine edits.

## How it was used

- Requirements were read from the repository's frozen specifications (`docs/specs/`), `AGENTS.md`, and issue #1 before any generation.
- Generated changes were reviewed line by line, executed in this workspace, and verified by the project's own commands (typecheck, lint, Vitest unit/API/contract suites, real-PostgreSQL integration suite, Playwright browser suite). Actual results are recorded in [docs/testing-verification.md](docs/testing-verification.md).
- Security-critical behavior (refresh rotation, revocation, authorization guards) was implemented from the reviewed design in `docs/features/identity-access/sds.md` and is covered by real-database tests, not mock-only assertions.

## Boundaries

- No generated content was accepted without execution and test evidence.
- No frozen specification, acceptance criterion, or test identifier was altered to accommodate generated code.
- AI output did not authorize commits, pushes, pull requests, merges, or releases; those actions require explicit human authorization.

## Disclosure for submission

This project was developed with the assistance of GitHub Copilot. All submitted code, tests, and documents were reviewed, executed, and verified by the author.

## Issue #2 assistance

OpenAI Codex assisted with the request-submission design, shared contracts, API/domain/persistence implementation, wizard, PostgreSQL setup and automated verification. The agent's major-mismatch recheck is recorded in `docs/features/request-submission/verification.md`; it does not replace independent teammate review. The owner separately authorized scoped commits, feature-branch push and PR creation; independent teammate review remains pending.

## Issue #3 assistance

OpenAI Codex assisted with branch inspection, planning, verification and documentation for request list and detail. The scoped [verification record](docs/features/request-list-detail/verification.md) states the results and limits. Independent teammate review remains pending.

## Issue #25 assistance

OpenAI Codex, supervised by the issue implementer, added the two production-image build steps to the existing `verify` job and prepared the CI quality-gate procedures, evidence ledger, and targeted README correction. It inspected the repository workflow, Dockerfiles, test configuration, existing coverage and the Lab 5 course text and starter CI example. Actual local verification and environment limitations are recorded in [CI quality gates](docs/labs/lab-05/ci-quality-gates.md); prior feature verification does not establish this issue's acceptance.

After a local integration failure, a separate Codex agent diagnosed the restart test's readiness deadline, and a fix agent increased only its bounded polling allowance from 50 to 100 attempts. Application behavior and test assertions were preserved. The verification record retains the original failure and subsequent results; this diagnosis and implementation work is not independent human review.

Codex assisted with hosted C-01 inspection and the isolated C-02 failing-check demonstration; the revision-specific evidence and limits are recorded in the CI quality-gates ledger. Agent inspection does not constitute independent human review. Independent human review, all-branch settings verification, project-board recovery and final public-access verification remain pending. The user subsequently authorized scoped commits, feature-branch publication and an implementation PR; this authorization does not cover merges, settings changes or deployment. The general submission declaration above describes earlier submitted work and does not attest human verification or acceptance of this Issue #25 change.

## Issue #27 assistance

OpenAI Codex assisted with planning, course and repository inspection, drafting the deployment guide, and reconciling the configuration inventory and evidence. It inspected hosted workflow records and read-only HTTPS and anonymous-access results. The user supplied workflow screenshots and reported completing the restart and redeploy; the guide distinguishes those reports from independently observed release and history evidence and records their limits. AI inspection does not substitute for independent teammate review. No cloud configuration or production data was changed by the agent for this documentation work. This disclosure does not attest acceptance or authorize publication.

The issue #27 documentation received independent approval on [PR #59](https://github.com/oangsa/approval-system/pull/59). That approval does not establish review of historical promotion PRs #57 and #58; see the [deployment guide](docs/labs/lab-05/deployment.md#13-evidence-index-and-known-limitations).

## Issue #71 assistance

OpenAI Codex assisted with the BUG-B01 fix, tests, local review and [regression evidence](docs/labs/lab-06/bug-b01-regression-evidence.md). Agent review does not constitute independent human review; the evidence record distinguishes executed checks, reported results and outstanding verification.

## Issue #6 assistance

@oangsa
prompt: $karpathy-guidelines $caveman
reflection/output: Applied supplied Karpathy guidelines and concise communication preferences to Issue #6 implementation.

## Issue #6 assistance

@oangsa
prompt: Implement

## Issue #6

## Type
- Full-stack Feature

## Sprint
- Sprint 2
- Planned primary owner: @oangsa — accountable for both API/DB and UI.
- Planned PR reviewer: @kittipichcha — independent teammate review, never self-review.
- Ownership allocation (2026-11-24): Balanced by existing issue estimates within each remaining sprint: 20 points per person in Sprint 2 and 20 points per person in Sprint 3, totaling 40 points each. #6 remains assigned to @oangsa at the owner's explicit request. The other teammate provides independent PR review. Estimates and frozen product/API/UI contracts are unchanged.
- Rebalance unstarted work if actual effort diverges; estimates do not prove equal actual contributions.

## Features
- `R01` — Save as Draft
- `R05` — Withdraw Request

## Depends on
- #2
- #5

## Scope
- Implement complete backend Domain/Application/Infrastructure/Presentation behavior, Drizzle data changes, shared Zod contracts, and permission validation needed for these features.
- Implement complete React Router 7 frontend routes, shadcn/ui + Tailwind-only UI, states and integration for the same features. Keep public SSR and authenticated client-loaded data isolated; use the owner-approved D-01 stack from #1: Node.js 24, npm Workspaces, root `package-lock.json`, Elysia through `@elysia/node`, TypeScript, Vitest for unit/API/contract/real-PostgreSQL integration tests and Playwright for browser E2E, with OOP/Clean Architecture, PostgreSQL/Drizzle and shared Zod contracts in `packages/contracts`. This runtime/toolchain amendment overrides obsolete engineering runtime wording only; all 54 features, frozen business/API/UI behavior, ownership and effort estimates remain unchanged.
- Complete incomplete draft save/reopen/edit orchestration and eligible withdrawal through backend lifecycle services, shared contracts and request/revision/task persistence.
- Extend New/Edit wizard with Save Draft at each eligible step, resume routes and unsaved-change handling; add owner withdrawal confirmation in detail/list actions and authoritative queue refresh.
- Reuse existing creation/decision/idempotency infrastructure; this issue owns complete draft/withdraw feature acceptance, not a second request engine.
- Add/update applicable unit, API/contract, real-PostgreSQL integration, security, concurrency and Playwright/E2E tests. Version feature SDS, UI/API/data contract, numbered AC, STS and DoD before implementation; preserve feature traceability and record actual verification evidence in this issue.
- Dependencies are integration prerequisites, not a ban on parallel implementation against the frozen shared contracts. Coordinate shared contract/schema changes and reuse earlier components; keep supporting consumer integrations separate from primary Feature ID ownership.

## Acceptance criteria
- [ ] After valid published type/version selection, `POST /api/v1/requests` plus key saves incomplete but supplied-value-valid draft and returns `201 RequestDetail`; before selection Save Draft explains why unavailable.
- [ ] Subsequent `PATCH /api/v1/requests/:id/draft` sends expectedVersion and changed working fields, returns `200 RequestDetail`, preserves omitted properties and replaces fields map as specified. Hidden keys remain rejected.
- [ ] Save from any wizard step does not require submission completeness; draft persists across reload/restart and appears only to owner, with no official number, submitted revision/cycle or review task.
- [ ] `/requests/:id/edit` resumes saved values and step navigation; form errors focus correct step, unsaved route/type changes warn, safe recoverable errors retain inputs.
- [ ] `POST /api/v1/requests/:id/withdraw` takes `{expectedVersion,reason?}` plus Idempotency-Key, returns `200 RequestDetail` WITHDRAWN only for own PENDING request. Reason is optional per frozen API, not invented mandatory validation.
- [ ] Withdrawal atomically closes unfinished tasks, preserves prior submitted snapshots/votes, appends actor/time/event and makes later decisions non-actionable.
- [ ] Foreign and terminal withdrawals are denied with safe 404/state-conflict semantics and no mutation. Stale versions conflict; same-key replay produces no duplicate history; changed body conflicts.
- [ ] True simultaneous withdrawal versus approve/reject yields one serializable valid ordering, with no post-withdraw vote or orphan state.
- [ ] UI confirms withdrawal, displays server status and refreshes request/queue; accessible busy/validation/forbidden/stale/network states work. Execute PG persistence/rollback/race and draft/withdraw E2E with evidence.
- [ ] Teammate reviews bounded implementation; feature PR targets `sprint-2-staging`, followed by reviewed promotion to `dev` then release-reviewed `main`. Run applicable typecheck, lint, build and planned tests; record actual commit/environment/results and disclose failures/skips. This planning issue asserts no implementation or passing tests.

## Required branch
`feature/6-draft-withdraw-lifecycle`

## Traceability
- Features: `R01`, `R05`
- Functional requirements: `FR-019`, `FR-023`
- Business rules: `BR-026`, `BR-028`, `BR-029`, `BR-033`, `BR-034`, `BR-044`
- Acceptance criteria: `AC-019`, `AC-023`
- Planned tests: `FT-019`, `FT-023`; `EP-033`, `EP-035`, `EP-038`, `API-08`, `DB-02`, `DB-08`, `CX-04`, `CX-14`, `SEC-02`, `UI-05`, `UI-06`, `E2E-01`, `E2E-06`
- Contracts: `docs/specs/specifications.md` (frozen product v1.0), `docs/specs/api-specs.md` (frozen v1.0.1), `docs/specs/ui-specs.md` (frozen v1.0), `docs/specs/test.md` (planned verification).
- Supporting design/traceability: `docs/specs/srs.md`, `docs/specs/system-sds.md`, `docs/specs/traceability.md`, `docs/sprints/sprint-2.md`, root `AGENTS.md`.
- API paths use `/api/v1` unless explicitly stated otherwise; suffixes within a named endpoint family share its prefix. Preserve frozen contracts over older non-frozen sprint suggestions or scaffold defaults; no additional product behavior is implied.

## Estimated effort
- 4 points (planning estimate, not hours)
- Includes business rules, backend/API, frontend/UI, shared schemas, migrations/data integration, negative/race testing, documentation and integration review.
reflection/output: Versioned Issue #6 SDS, API/UI/data decisions, numbered acceptance criteria, STS and DoD before implementation. Reused request/decision transaction and idempotency infrastructure for optional-reason owner withdrawal, cancellation, preserved submitted evidence and audit note migration. Added owner draft resume and withdrawal UI, changed-fields PATCH orchestration, queue refresh and automated contract/component/PostgreSQL/browser coverage. Actual checks, initial failures, environment and remaining teammate-review/promotion gates are recorded in docs/features/draft-withdraw-lifecycle/verification.md. Existing user edits to AGENTS.md preserved; no commits, pushes or publication performed.

## Issue #6 assistance

@oangsa
prompt: use $scrutinize the implementation once to trace every single implementation mismatches, and fix if needed
reflection/output: Ran one scrutinize pass across frozen contracts, routes, schemas, application/domain authorization, transactional persistence, idempotency, decision races, services, wizard, owner actions and queue refresh. Reproduced and repaired invalid quantity exceptions, completed-step validation bypass, premature draft version gating, omitted line-item identity changes, UUID replay scope mismatch, missing stale-draft reload, forbidden editor retention, missing support Request IDs, obsolete monetary values after form review, and withdrawal reload/close/permission propagation. Added regression tests and recorded actual failed-before/passed-after checks in docs/features/draft-withdraw-lifecycle/review.md. Preserved existing user changes; no commits, pushes or external publication.

## Issue #6 assistance

@oangsa
prompt: $caveman commit, push and oprn pr to sprint-2-staging with issue 6 closing in body
reflection/output: Inspected and split existing authorized changes into scoped policy, design, shared-contract, backend, frontend and verification commits. Fresh npm run check passed typecheck, lint, 423 tests and builds; git diff --check passed. Source hashes match retained evidence for 107 PostgreSQL and 36 browser tests, which were not rerun in this publication turn. Prepared feature branch publication and PR targeting sprint-2-staging with Closes #6; independent teammate review remains required.


## Issue #6 assistance

@oangsa
prompt: fix
reflection/output: Inspected the clean Issue #6 feature branch and requested the missing failure details before changing code.

## Issue #6 assistance

@oangsa
prompt: ﻿2026-11-24T06:43:06.5250371Z ##[group]Run docker run --rm --init --network host --ipc host \
docker run --rm --init --network host --ipc host \
  --user "$(id -u):$(id -g)" \
  -e HOME=/tmp -e CI=true -e NODE_ENV -e TEST_DATABASE_URL \
  -v "$GITHUB_WORKSPACE:/work" -w /work \
  approval-playwright:ci npm run test:e2e
shell: /usr/bin/bash -e {0}
env:
  NODE_ENV: test
  TEST_DATABASE_URL: ***127.0.0.1:5432/workflow_test

> test:e2e
> playwright test

[WebServer] 
[WebServer]   dist/index.js  155.3kb
[WebServer] 
[WebServer] ⚡ Done in 17ms

Running 36 tests using 1 worker
····················F::error file=e2e/draft-withdraw.spec.ts,title=[chromium] › e2e/draft-withdraw.spec.ts:32:1 › DW-AC-01–04 incomplete saves, reload/resume, navigation warning and input-preserving retry,line=83,col=44::  1) [chromium] › e2e/draft-withdraw.spec.ts:32:1 › DW-AC-01–04 incomplete saves, reload/resume, navigation warning and input-preserving retry %0A    Error: dialog.accept: Cannot accept dialog which is already handled!%0A%0A      81 |     await expect(page).toHaveURL(new RegExp(`/requests/${draft.id}/edit$`));%0A      82 |     await expect(page.getByLabel("Title (required)", { exact: true })).toHaveValue(`${title} unsaved`);%0A    > 83 |     page.once("dialog", (dialog) => dialog.accept());%0A         |                                            ^%0A      84 |     await page.getByRole("link", { name: "My Requests", exact: true }).click();%0A      85 |     await page.getByRole("textbox", { name: "Search", exact: true }).fill(title);%0A      86 |     const row = page.getByRole("row").filter({ hasText: title });%0A        at _Page.<anonymous> (/work/e2e/draft-withdraw.spec.ts:83:44)
  1) [chromium] › e2e/draft-withdraw.spec.ts:32:1 › DW-AC-01–04 incomplete saves, reload/resume, navigation warning and input-preserving retry 
    Error: locator.fill: Test ended.
    Call log:
      - waiting for getByRole('textbox', { name: 'Search', exact: true })


      83 |     page.once("dialog", (dialog) => dialog.accept());
      84 |     await page.getByRole("link", { name: "My Requests", exact: true }).click();
    > 85 |     await page.getByRole("textbox", { name: "Search", exact: true }).fill(title);
         |                                                                      ^
      86 |     const row = page.getByRole("row").filter({ hasText: title });
      87 |     await row.getByRole("link", { name: "Resume draft" }).click();
      88 |     await expect(page.getByLabel("Title (required)", { exact: true })).toHaveValue(title);
        at /work/e2e/draft-withdraw.spec.ts:85:70
···············

  1) [chromium] › e2e/draft-withdraw.spec.ts:32:1 › DW-AC-01–04 incomplete saves, reload/resume, navigation warning and input-preserving retry 

    Error: dialog.accept: Cannot accept dialog which is already handled!

      81 |     await expect(page).toHaveURL(new RegExp(`/requests/${draft.id}/edit$`));
      82 |     await expect(page.getByLabel("Title (required)", { exact: true })).toHaveValue(`${title} unsaved`);
    > 83 |     page.once("dialog", (dialog) => dialog.accept());
         |                                            ^
      84 |     await page.getByRole("link", { name: "My Requests", exact: true }).click();
      85 |     await page.getByRole("textbox", { name: "Search", exact: true }).fill(title);
      86 |     const row = page.getByRole("row").filter({ hasText: title });
        at _Page.<anonymous> (/work/e2e/draft-withdraw.spec.ts:83:44)

    Error: locator.fill: Test ended.
    Call log:
      - waiting for getByRole('textbox', { name: 'Search', exact: true })


      83 |     page.once("dialog", (dialog) => dialog.accept());
      84 |     await page.getByRole("link", { name: "My Requests", exact: true }).click();
    > 85 |     await page.getByRole("textbox", { name: "Search", exact: true }).fill(title);
         |                                                                      ^
      86 |     const row = page.getByRole("row").filter({ hasText: title });
      87 |     await row.getByRole("link", { name: "Resume draft" }).click();
      88 |     await expect(page.getByLabel("Title (required)", { exact: true })).toHaveValue(title);
        at /work/e2e/draft-withdraw.spec.ts:85:70

    attachment #1: screenshot (image/png) ──────────────────────────────────────────────────────────
    artifacts/playwright/results/draft-withdraw-DW-AC-01–04-3b26b--and-input-preserving-retry-chromium/test-failed-1.png
    ────────────────────────────────────────────────────────────────────────────────────────────────

    Error Context: artifacts/playwright/results/draft-withdraw-DW-AC-01–04-3b26b--and-input-preserving-retry-chromium/error-context.md

    attachment #3: trace (application/zip) ─────────────────────────────────────────────────────────
    artifacts/playwright/results/draft-withdraw-DW-AC-01–04-3b26b--and-input-preserving-retry-chromium/trace.zip
    Usage:

        npx playwright show-trace artifacts/playwright/results/draft-withdraw-DW-AC-01–04-3b26b--and-input-preserving-retry-chromium/trace.zip

    ────────────────────────────────────────────────────────────────────────────────────────────────

  1 failed
    [chromium] › e2e/draft-withdraw.spec.ts:32:1 › DW-AC-01–04 incomplete saves, reload/resume, navigation warning and input-preserving retry 
  35 passed (53.4s)
##[notice]  1 failed
    [chromium] › e2e/draft-withdraw.spec.ts:32:1 › DW-AC-01–04 incomplete saves, reload/resume, navigation warning and input-preserving retry 
  35 passed (53.4s)
Process completed with exit code 1.
reflection/output: Reproduced the exact double-handled dialog error using delayed Chromium confirmation. Traced the failure to unsynchronized one-shot handlers: unchanged URL/input assertions can finish before the first navigation dialog arrives. Updated all four native-confirmation checks in e2e/draft-withdraw.spec.ts to await both the triggering click and the dialog response, asserting confirmation type. Application behavior and acceptance assertions remain intact. Verification results are recorded in docs/features/draft-withdraw-lifecycle/verification.md. No commit or push performed.

## Issue #6 assistance

@oangsa
prompt: commit and push
reflection/output: Reviewed the focused dialog synchronization fix and verification records, then prepared a scoped fix commit for the current feature/6-draft-withdraw-lifecycle branch and publication to its origin branch. Prior verification passed 10/10 repeated affected browser checks, 423 tests, typecheck, lint and build. No merge or branch promotion requested.

## Issue #6 assistance

@oangsa
prompt: I am considering to remove commit sha from PR desc because its just redundunt
reflection/output: Recommended removing commit SHA references from the PR description because GitHub already tracks commits, while keeping behavior, rationale, validation and Closes #6.

## Issue #6 assistance

@oangsa
prompt: can you do it
reflection/output: Updated PR #87 through the GitHub connector, changing “Validation at ba97462:” to “Validation:”. Verified the returned description preserves all other content, including validation details and Closes #6. Assistance records appended locally; no source commit or push performed.

## Issue #6 assistance

@oangsa
prompt: PR #87 Review — Draft & Withdrawal Lifecycle

Review Verdict: REQUEST CHANGES

- PR: https://github.com/oangsa/approval-system/pull/87
- Reviewed commit: "fe7987b2a7e9b89d692d8eeea0e2060521d7104f"
- Issue: #6
- Features: R01 — Save as Draft, R05 — Withdraw Request
- Source branch: "feature/6-draft-withdraw-lifecycle"
- Target branch: "sprint-2-staging"
- Overall implementation quality: 8.8/10
- CI status: Passed
- Blocking findings: 3
- Merge recommendation: NO-GO

1. Review Policy

Only serious edge cases and implementation mismatches are considered blockers. Minor UI improvements, architectural preferences, hypothetical future requirements, and unrelated features are excluded.

The implementation is largely complete. The withdrawal lifecycle is particularly well implemented, with appropriate authorization, transactional persistence, idempotency, and concurrency protection. However, three draft lifecycle implementation mismatches must be resolved before merging.

The following findings are based on source-code execution paths and have not been independently reproduced in a local runtime.

2. Blocking Findings

B01 — Changing a form version can silently overwrite an omitted monetary value

Severity: P1 — Blocker
Feature: R01
Category: Backend / Data Integrity

Affected files:

- "apps/api/src/Applications/Requests/RequestService.ts:64–75"
- "apps/api/src/Domains/Requests/RequestRules.ts:79–85"

Problem:

The application reconstructs existing editable content using the newly selected form definition rather than the original definition under which the draft was saved.

const config = await repository.Configuration(
    detail.typeId,
    selectedVersionId,
    actor.account.id
);

let content = editableContent(detail, config.definition);

Inside "editableContent":

monetaryAmount: definition.supportsLineItems
    ? null
    : revision.amount

An omitted monetary property can consequently be cleared or reinterpreted when the form definition changes.

Reproduction scenario:

1. Create a draft using a direct monetary amount of THB 5,000.
2. Publish a newer definition that changes monetary authority to line items.
3. PATCH the draft using only "expectedVersion" and "formDefinitionVersionId".
4. The previous monetary amount is discarded during content reconstruction, despite not being explicitly cleared.

Contract violation:

- PATCH must preserve omitted properties.
- Supplied values must remain applicable and valid.
- Incompatible content must not be silently discarded.
- Failed validation must preserve prior durable state.

Required fix:

1. Load the original saved form definition.
2. Reconstruct existing editable content using that original definition.
3. Apply explicitly supplied PATCH changes.
4. Validate the resulting content against the target definition.
5. Reject incompatible retained values unless the caller explicitly clears or replaces them.
6. Preserve transactional rollback behavior.

Do not introduce a premature active-version requirement for draft creation or saving. Preserve the frozen API rule that the active published version is enforced at initial submission.

Required regression tests:

- Direct monetary amount to line-item definition migration.
- Line-item definition to direct monetary amount migration.
- Preservation of omitted monetary properties.
- Explicit clearing or replacement of incompatible values.
- Rejection without mutation when retained content is incompatible.
- Existing ordinary PATCH omission-preservation behavior.

---

B02 — Changing request type inside the edit route leaves the wizard associated with the wrong URL

Severity: P2 — Blocker
Feature: R01
Category: Frontend / Routing / Persistence

Affected files:

- "apps/web/app/modules/requests/RequestWizard.tsx:206–222"
- "apps/web/app/modules/requests/RequestWizard.tsx:160–179"

Problem:

Changing the request type correctly warns the user and creates a new editing session:

session.current = new RequestEditingSession();

However, after successfully saving the newly created draft, the current edit route remains associated with the original draft ID.

Reproduction scenario:

1. Open Draft A at "/requests/A/edit".
2. Navigate back to the Request Type step.
3. Select a different request type.
4. Confirm the type-change warning.
5. Save the new draft.
6. Draft B is successfully created in the database.
7. The browser remains at "/requests/A/edit".
8. Refresh the browser.
9. Draft A is restored instead of Draft B.

Although Draft B is persisted and accessible through the resume link, the current editor's resource identity does not match its URL.

Contract violation:

- Saved drafts must be resumable across browser reloads.
- The edit route must restore the correct saved request.
- Successful save confirmation must correspond to the request being edited.

Required fix:

1. Synchronize the edit route with the authoritative ID returned by the successful draft creation.
2. Use an appropriate route replacement strategy.
3. Preserve the current wizard content and navigation state where appropriate.
4. Prevent an unnecessary unsaved-change confirmation after successful persistence.
5. Preserve the original draft without mutation.
6. Do not create duplicate drafts during unchanged retries.

An equivalent implementation that explicitly transitions to the new-request route before creating a different draft is acceptable, provided resource identity and reload behavior remain coherent.

Required regression tests:

- Open Draft A and change its request type.
- Cancel the type-change confirmation and verify that Draft A remains unchanged.
- Confirm the type change and save Draft B.
- Verify that the active editor corresponds to Draft B.
- Refresh the browser and verify that Draft B is restored.
- Verify that Draft A remains unchanged.
- Verify that retries do not create duplicate drafts.

---

B03 — Unchanged Save Draft can incorrectly report success using stale cached state

Severity: P2 — Blocker
Feature: R01
Category: Concurrency / Server Authority

Affected file:

- "apps/web/app/services/requestService.ts:24–40"

Problem:

The editing service returns its cached response without contacting the server when the local content has not changed.

if (this.saved && this.savedContent === serialized)
    return this.saved;

This optimization bypasses authoritative request status, version, and permission revalidation.

Reproduction scenario:

1. Open the same draft in two browser tabs.
2. Submit the request from Tab A.
3. The server transitions the request to PENDING and creates its official number and approval tasks.
4. In Tab B, press Save Draft without changing its local content.
5. The service returns the cached DRAFT response.
6. The wizard incorrectly displays:

«Draft saved. No request number or approval task has been created.»

The displayed message contradicts the authoritative server state.

A similar mismatch can occur when another session edits the draft or the requester loses editing permission.

Contract violation:

- Request status must reflect authoritative server state.
- Stale versions must be handled safely.
- Terminal and otherwise ineligible requests must not report successful draft updates.
- The UI must not display false success.

Required fix:

1. Remove the unconditional cached-success return or replace it with authoritative revalidation.
2. Verify that the request remains an editable DRAFT.
3. Verify that the current server version matches the editing session.
4. Verify current editing authorization.
5. Route stale, invalid-transition, and permission errors through existing recovery states.
6. Preserve local inputs during recoverable errors.
7. Preserve stable idempotency behavior.

Avoid creating unnecessary audit events or incrementing request versions solely to validate an unchanged draft when an authoritative read can satisfy the requirement.

Required regression tests:

- Unchanged Save Draft while server state remains unchanged.
- Unchanged Save Draft after another session modifies the draft.
- Unchanged Save Draft after another session submits the request.
- Unchanged Save Draft after editing permission is revoked.
- No misleading success message after failed revalidation.
- Existing changed-content and lost-response retry behavior.

3. Acceptance Criteria Review

#| Acceptance criterion| Result
1| Initial incomplete draft creation and selection prerequisite| PASS
2| PATCH version checking, omission preservation, and hidden-field rejection| FAIL — B01
3| Draft persistence, owner isolation, and absence of approval artifacts| PASS
4| Edit route, resume, navigation, and error recovery| FAIL — B02, B03
5| Owner-only PENDING withdrawal with optional reason| PASS
6| Atomic cancellation and preservation of historical evidence| PASS
7| Foreign, terminal, stale, and idempotency protection| PASS
8| Simultaneous withdrawal versus approval/rejection| PASS
9| Withdrawal UI, authoritative refresh, and automated verification| PASS
10| Independent review, verification evidence, and promotion workflow| PENDING

Summary:

- Passed: 7/10
- Failed: 2/10
- Pending: 1/10

4. R05 — Withdrawal Lifecycle Assessment

Result: PASS — No implementation blockers identified.

The following requirements are correctly implemented:

- Optional withdrawal reason.
- Current identity and role validation.
- Owner authorization.
- PENDING-only withdrawal.
- Optimistic version checking.
- Idempotent replay before stale-version rejection.
- Changed-body idempotency conflict.
- Atomic cancellation of unfinished approval tasks.
- Cancelled task version increments.
- Preservation of submitted snapshots.
- Preservation of previously accepted votes.
- Audit actor, timestamp, and optional reason.
- Transactional outbox event.
- Atomic rollback.
- Shared locking with decision operations.
- Authoritative request refresh.
- Reviewer queue refresh.
- Accessible confirmation and recovery states.

Both withdrawal and approval/rejection acquire the same request-row lock before modifying cycle, stage, and slot state.

The PostgreSQL tests use independent connections and synchronization before lock acquisition, providing meaningful evidence of actual concurrent execution.

No withdrawal lifecycle redesign is required.

5. Verification Review

Latest GitHub Actions workflow:

https://github.com/oangsa/approval-system/actions/runs/45343939956

Verification| Latest CI result
npm clean installation| PASS
TypeScript typecheck| PASS
ESLint| PASS
Frontend tests| PASS
Backend tests| PASS
Shared contract tests| PASS
Workspace builds| PASS
Release tests| PASS
Production Docker builds| PASS
Database migrations| PASS
PostgreSQL integration tests| PASS
Playwright browser tests| PASS

Retained local verification evidence reports:

- Unit/API/contract tests: 423 passed.
- Real PostgreSQL integration tests: 107 passed.
- Playwright E2E tests: 36 passed.

These totals originate from the retained verification document. The latest CI job independently confirms successful integration and browser test steps, although its exact test totals were not independently counted during this review.

The earlier Playwright failure involving a double-handled confirmation dialog has been addressed. The latest successful CI run means that previous failure is not an outstanding blocker.

6. Architecture and Scope Compliance

Requirement| Result
Node.js 24| Compliant
npm Workspaces| Compliant
Elysia through Node.js runtime| Compliant
Shared Zod contracts| Compliant
OOP / Clean Architecture| Compliant
PostgreSQL / Drizzle| Compliant
React Router 7| Compliant
shadcn/ui and Tailwind| Compliant for reviewed changes
Authenticated client-loaded data| Compliant
Existing lifecycle infrastructure reused| Compliant
Feature SDS, AC, STS, and DoD| Present
Frozen product contracts| Except identified mismatches
Required feature branch| Compliant
Required staging target| Compliant
Independent teammate review| Pending
Verification evidence posted to Issue #6| Outstanding

7. Implementation Constraints for Repairs

- Keep changes bounded to the identified findings.
- Preserve all frozen business, API, and UI contracts.
- Do not introduce a second request lifecycle engine.
- Do not redesign the existing withdrawal implementation.
- Do not alter unrelated feature ownership.
- Do not introduce mandatory withdrawal reason validation.
- Do not require the active published form version prematurely during draft saving.
- Do not weaken existing tests or remove acceptance assertions to achieve passing CI.
- Do not introduce unnecessary dependencies or database migrations.
- Do not implement unrelated Sprint 2 or Sprint 3 features.
- Preserve existing authorization, idempotency, transaction, and concurrency guarantees.
- Follow root "AGENTS.md", including applicable AI assistance recording requirements.

Returned-request editing, resubmission, delegation, notifications, and other separately owned features are outside this review's repair scope.

8. Required Verification Before Merge

- [ ] Resolve B01 — Monetary value preservation across form-definition changes.
- [ ] Resolve B02 — Draft editor resource and URL synchronization.
- [ ] Resolve B03 — Authoritative validation of unchanged draft saves.
- [ ] Reproduce each confirmed finding before applying its fix where feasible.
- [ ] Add targeted regression tests for all confirmed findings.
- [ ] Run typecheck.
- [ ] Run lint.
- [ ] Run unit, API, and contract tests.
- [ ] Run real PostgreSQL integration tests.
- [ ] Run Playwright E2E tests.
- [ ] Run workspace builds.
- [ ] Run "git diff --check" and disclose any pre-existing or intentionally preserved exceptions.
- [ ] Record actual verification results, environment, and tested commit.
- [ ] Disclose failures, skipped tests, and unexecuted verification.
- [ ] Update applicable feature design, test, and verification documentation.
- [ ] Record verification evidence in Issue #6.
- [ ] Obtain independent teammate review from "@kittipichcha".
- [ ] Preserve the required staging-to-dev-to-main promotion workflow.

9. Final Assessment

Category| Score
Backend and lifecycle| 9/10
Frontend integration| 8/10
Security and authorization| 9.5/10
Concurrency and transactions| 9.5/10
Testing and verification| 9/10
Contract compliance| 8/10
Overall| 8.8/10

Final verdict: REQUEST CHANGES — NO-GO.

The core architecture is sound, the withdrawal lifecycle satisfies the important business and security requirements, and the latest CI verification is successful.

A narrowly scoped repair is recommended rather than a comprehensive rewrite.

Once the three identified implementation mismatches are resolved, their regression tests pass, verification evidence is recorded, and independent teammate approval is obtained, no currently identified architectural blocker should prevent PR #87 from merging into "sprint-2-staging".
 fix fic
reflection/output: Reproduced B01 in two real-PostgreSQL tests and B02/B03 in nine frontend tests before repairs. Draft PATCH now reconstructs with the original immutable definition before applying and validating target-version changes. Successful creation after a type change replaces the edit URL with the authoritative draft ID after dirty state clears, retaining wizard step. Unchanged Save revalidates server status, editing permission and version through GET, clears prior success, and uses existing recovery states. Submit keeps authoritative endpoint replay for lost responses. Added targeted session/component/PostgreSQL/browser regressions and updated feature design, test and verification records. Actual verification and remaining external gates are recorded in docs/features/draft-withdraw-lifecycle/verification.md. Existing ai_use.md edits preserved; no commit, push, merge or release performed.

Verification follow-up: All final local checks passed: 434 unit/API/contract/component tests, 109 PostgreSQL tests, 39 Playwright tests, 13 release tests, typecheck, lint, builds and diff check. GitHub Issue #6 evidence was prepared locally, but automatic approval review rejected posting because the connector exposed PR #6 instead of the authorized Issue #6. No external comment was posted and no workaround was attempted. Independent teammate approval and reviewed promotion remain pending.

## Issue #6 assistance

@oangsa
prompt: commit and push to pr87
reflection/output: Verified PR #87 is open from feature/6-draft-withdraw-lifecycle to sprint-2-staging and its remote head matches the reviewed base. Reviewed unstaged/staged diffs, split SDS/AC/STS, B01, B02, B03 and final evidence into scoped commits, preserving directly related tests and prior assistance records. All seven source/test hashes match the passing verification; diff check passes. Prepared the authorized normal push to the existing PR source branch, with no force push, merge, release or external issue comment. Prior verification remains 434 unit/API/contract/component, 109 PostgreSQL, 39 browser and 13 release tests plus typecheck/lint/build; runtime suites were not repeated for commit packaging.

## Issue #6 assistance

@oangsa
prompt: fix B04 — Review summary displays obsolete line items (P2)

Problem: When a draft migrates to a newer form definition that no longer supports line items, the wizard still displays old items in the review summary, even though the API payload excludes them.

Affected file: RequestWizard.tsx

Required fix:

* Clear incompatible monetary values and line items after the user confirms the form-version migration.
* Render the review summary using the canonical payload() instead of raw form state.
* Preserve compatible values and retain all original values if migration is cancelled.
* Add regression tests for form-version migration, review summary accuracy and draft persistence.
* Update the SDS, acceptance criteria, STS and verification evidence.

Expected result: The displayed review summary matches the actual submission payload, and obsolete values never reappear.

No backend or database migration changes are required.
reflection/output: Reproduced three B04 failures before repair: raw obsolete items in canonical review, migrated obsolete items in review, and an old direct amount reappearing when a later version restores direct monetary support. Confirmed migration now clears incompatible monetary/item state while retaining compatible content; cancellation leaves the original definition and values unchanged. Review summary values, items and totals now use payload(). Added component regressions for canonical rendering, cancellation, compatible retention and permanent clearing, plus a real browser migration/save/reload regression. Updated SDS, acceptance criteria, STS and verification evidence. Backend, shared contracts and migrations remain unchanged. Actual checks and publication status are recorded in docs/features/draft-withdraw-lifecycle/verification.md.

B04 verification follow-up: npm run check passed typecheck, lint, 439 tests across 46 files and all workspace builds. All 23 lifecycle component tests pass after three failing-before regressions. First full browser run passed B04 but exposed B02's pre-existing dependence on another suite's alternate type fixture (39 passed / 1 failed). Made that browser fixture explicit without weakening assertions, recreated the task-owned database, and reran: all 40 browser tests passed. Final typecheck/lint and diff check passed. Standalone PostgreSQL integration/release/Docker suites were not rerun for this frontend change. No commit, push or external comment performed for B04.

## Issue #6 assistance

@oangsa
prompt: commit and push
reflection/output: Verified PR #87 remains open from feature/6-draft-withdraw-lifecycle to sprint-2-staging and fetched its unchanged remote head. Reviewed unstaged and staged diffs, split B04 specifications, the independent browser-fixture correction, B04 behavior with its regressions, and final evidence into scoped commits. Confirmed all three source/test hashes still match the passing 439-test workspace and 40-test browser verification; diff check passes. Prepared the authorized normal push to PR #87's existing source branch. Runtime suites were not repeated for history-only packaging. No force push, merge, release or external issue comment performed.

## Issue #6 assistance

@oangsa
prompt: fix 

Run docker run --rm --init --network host --ipc host \

> test:e2e
> playwright test

[WebServer] 
[WebServer]   dist/index.js  155.6kb
[WebServer] 
[WebServer] ⚡ Done in 19ms

Running 40 tests using 1 worker
·····························F::error file=e2e/request-list-detail.spec.ts,title=[chromium] › e2e/request-list-detail.spec.ts:12:1 › REQ-E2E-01 and REQ-E2E-02: requester list and persisted detail,line=68,col=83::  1) [chromium] › e2e/request-list-detail.spec.ts:12:1 › REQ-E2E-01 and REQ-E2E-02: requester list and persisted detail %0A    Error: locator.click: Error: strict mode violation: getByRole('dialog', { name: 'Advanced filters' }).getByRole('button', { name: 'General request (GENERAL)' }) resolved to 2 elements:%0A        1) <button type="button" class="inline-flex shrink-0 items-center gap-2 rounded-md text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background disabled:pointer-events-none disabled:opacity-50 motion-reduce:transition-none text-muted-foreground hover:bg-accent hover:text-foreground min-h-11 py-2 w-full min-w-0 justify-start whitespace-normal px-3 text-left">…</button> aka getByRole('button', { name: 'General request (GENERAL)' }).first()%0A        2) <button type="button" class="inline-flex shrink-0 items-center gap-2 rounded-md text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background disabled:pointer-events-none disabled:opacity-50 motion-reduce:transition-none text-muted-foreground hover:bg-accent hover:text-foreground min-h-11 py-2 w-full min-w-0 justify-start whitespace-normal px-3 text-left">…</button> aka getByRole('button', { name: 'General request (GENERAL)' }).nth(1)%0A%0A    Call log:%0A      - waiting for getByRole('dialog', { name: 'Advanced filters' }).getByRole('button', { name: 'General request (GENERAL)' })%0A%0A%0A      66 |     await filterDialog.getByLabel("Created through", { exact: true }).fill("2099-12-31");%0A      67 |     await filterDialog.getByRole("button", { name: "Request type All request types" }).click();%0A    > 68 |     await filterDialog.getByRole("button", { name: "General request (GENERAL)" }).click();%0A         |                                                                                   ^%0A      69 |     const searchResponse = page.waitForResponse((response) => response.url().endsWith("/v1/requests/search") && response.request().method() === "POST");%0A      70 |     await filterDialog.getByRole("button", { name: "Apply filters" }).click();%0A      71 |     const filteredResponse = await searchResponse;%0A        at /work/e2e/request-list-detail.spec.ts:68:83
··········

  1) [chromium] › e2e/request-list-detail.spec.ts:12:1 › REQ-E2E-01 and REQ-E2E-02: requester list and persisted detail 

    Error: locator.click: Error: strict mode violation: getByRole('dialog', { name: 'Advanced filters' }).getByRole('button', { name: 'General request (GENERAL)' }) resolved to 2 elements:
        1) <button type="button" class="inline-flex shrink-0 items-center gap-2 rounded-md text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background disabled:pointer-events-none disabled:opacity-50 motion-reduce:transition-none text-muted-foreground hover:bg-accent hover:text-foreground min-h-11 py-2 w-full min-w-0 justify-start whitespace-normal px-3 text-left">…</button> aka getByRole('button', { name: 'General request (GENERAL)' }).first()
        2) <button type="button" class="inline-flex shrink-0 items-center gap-2 rounded-md text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background disabled:pointer-events-none disabled:opacity-50 motion-reduce:transition-none text-muted-foreground hover:bg-accent hover:text-foreground min-h-11 py-2 w-full min-w-0 justify-start whitespace-normal px-3 text-left">…</button> aka getByRole('button', { name: 'General request (GENERAL)' }).nth(1)

    Call log:
      - waiting for getByRole('dialog', { name: 'Advanced filters' }).getByRole('button', { name: 'General request (GENERAL)' })


      66 |     await filterDialog.getByLabel("Created through", { exact: true }).fill("2099-12-31");
      67 |     await filterDialog.getByRole("button", { name: "Request type All request types" }).click();
    > 68 |     await filterDialog.getByRole("button", { name: "General request (GENERAL)" }).click();
         |                                                                                   ^
      69 |     const searchResponse = page.waitForResponse((response) => response.url().endsWith("/v1/requests/search") && response.request().method() === "POST");
      70 |     await filterDialog.getByRole("button", { name: "Apply filters" }).click();
      71 |     const filteredResponse = await searchResponse;
        at /work/e2e/request-list-detail.spec.ts:68:83

    attachment #1: screenshot (image/png) ──────────────────────────────────────────────────────────
    artifacts/playwright/results/request-list-detail-REQ-E2-1ab2e-r-list-and-persisted-detail-chromium/test-failed-1.png
    ────────────────────────────────────────────────────────────────────────────────────────────────

    Error Context: artifacts/playwright/results/request-list-detail-REQ-E2-1ab2e-r-list-and-persisted-detail-chromium/error-context.md

    attachment #3: trace (application/zip) ─────────────────────────────────────────────────────────
    artifacts/playwright/results/request-list-detail-REQ-E2-1ab2e-r-list-and-persisted-detail-chromium/trace.zip
    Usage:

        npx playwright show-trace artifacts/playwright/results/request-list-detail-REQ-E2-1ab2e-r-list-and-persisted-detail-chromium/trace.zip

    ────────────────────────────────────────────────────────────────────────────────────────────────

  1 failed
    [chromium] › e2e/request-list-detail.spec.ts:12:1 › REQ-E2E-01 and REQ-E2E-02: requester list and persisted detail 
  39 passed (1.0m)
Notice:   1 failed
    [chromium] › e2e/request-list-detail.spec.ts:12:1 › REQ-E2E-01 and REQ-E2E-02: requester list and persisted detail 
  39 passed (1.0m)
reflection/output: Traced the duplicate picker buttons to the published-version PostgreSQL fixture copying the GENERAL seed code instead of preserving its own type identity. Reproduced the exact browser strict-mode violation by isolating the two conflicting definitions on a task-owned disposable database; added a failing-before metadata-search assertion. Updated the fixture to copy its currently published definition. Verification results are recorded in docs/features/draft-withdraw-lifecycle/verification.md. No product/UI/contract changes, commit, push or external comment.

## Issue #6 assistance

@oangsa
prompt: commit and push
reflection/output: Reviewed the fixture correction, regression assertion, verification evidence and assistance records. Fetched the existing feature branch and confirmed local HEAD matches its remote head. Prepared one scoped test(requests) commit for this cohesive fixture correction and its evidence, followed by the authorized normal push to feature/6-draft-withdraw-lifecycle. Prior verification remains 439 workspace tests, 109 PostgreSQL tests and 40 browser tests, plus typecheck/lint/build; no code changed during packaging and runtime suites were not repeated. The six whitespace flags in ai_use.md preserve the previous exact prompt. No force push, merge, release or external comment.

## Issue #6 assistance

@oangsa
prompt: So, we can do like this, right

oangsa #6 -> #8 -> #9 (ทำได้ยาว ๆ เลย)
kittipicha #7 (Wait for #6) -> #11 -> #10 (Have to wait for #9)
reflection/output: Checked the live dependency lists and scope for issues #6–#11. Confirmed the proposed order is valid, with #7 depending on #6 and #10 on #9 for integration. Recommended starting #11 while #6 is pending because #11 depends only on #3 and #5, then integrating #7 after #6 and #10 after #9. Clarified that the issues explicitly permit parallel implementation against frozen contracts before dependencies merge. No GitHub issue, product code, commit or push changes.

## Issue #6 assistance

@oangsa
prompt: fix 

PR #87 — Blocking findings
| ID | Finding | Requirement | What to change |
|---|---|---|---|
| B05 | Saving an unchanged draft can send a PATCH when the same fields arrive in a different key order. This increments the version and adds an audit entry. | DW-AC-02/04: PATCH sends only changed fields. Unchanged Save verifies server state without writing. | In requestService.ts, compare field maps independent of key order. Test that reordered keys trigger a GET with no PATCH or new audit entry. |
| B06 | The API returns lineItems.0.quantity, while the frozen contract requires lineItems[0].quantity. | API spec §7 and DW-AC-04: Use canonical error paths and focus the invalid field. | In RequestRoutes.ts, emit bracket-form paths. In RequestWizard.tsx, map them to the existing input IDs. Test that the API returns the exact path and the wizard focuses the affected input. |
| B07 | Closing the withdrawal dialog can lose keyboard focus when the Withdraw button disappears. | UI spec and DW-AC-08: Accessible confirmation with focus restored when the dialog closes. | In RequestOwnerActions.tsx and its parent views, return focus to the trigger when it survives. Otherwise, focus the updated detail status or the list search input. Verify both paths in Playwright. |
| B08 | Issue #6 is missing its required verification record. | Issue #6 and DW-AC-09: Record actual verification results on the issue. | After final CI, post the tested SHA, PR and CI links, results, and any failures or skips directly on Issue #6. |
reflection/output: Repaired PR #87 blocking findings B05–B07 and prepared B08 without committing, pushing, or posting to GitHub yet. Updated apps/web/app/services/requestService.ts to compare and serialize request content and idempotency bodies using recursive key-sorted canonical JSON so reordered dynamic field keys still trigger GET revalidation with zero PATCH writes or audit events. Updated apps/api/src/Presentations/Routes/RequestRoutes.ts and apps/api/src/Domains/Requests/RequestRules.ts to emit canonical bracket-form validation paths (such as lineItems[0].quantity and lineItems[0].description) and evaluate per-item total bounds before aggregate lineItems bounds, and updated apps/web/app/modules/requests/RequestWizard.tsx to map bracket paths to input IDs for step routing, aria-invalid, and focus. Updated apps/web/app/modules/requests/RequestOwnerActions.tsx, RequestResult.tsx, RequestDetailPage.tsx, RequestDetailTabs.tsx, and RequestListPage.tsx so closing the withdrawal dialog restores focus to the Withdraw trigger when it survives and moves focus to the RequestStatus badge on detail or the list search input on My Requests when Withdraw disappears. Added unit, component, PostgreSQL HTTP, and Playwright browser regressions; updated SDS, AC, STS, DoD, verification.md, and issue-comment.md. Verified npm run check (typecheck, lint, 448 tests across 46 files, builds), 109 PostgreSQL integration tests, and 43 Playwright browser tests all passed with zero skips.

## Issue #6 assistance

@oangsa
prompt: do it
reflection/output: Packaged the verified B05–B07 repairs, regressions, feature docs, and assistance records into scoped atomic commits on feature/6-draft-withdraw-lifecycle, pushed normally to PR #87, awaited the final GitHub Actions Verification CI run, and posted the final verification record (tested SHA, PR/CI links, actual results, and failures/skips disclosure) directly on Issue #6 for B08. No force push, merge, or release performed.

## Issue #6 assistance

@oangsa
prompt: do it
reflection/output: Packaged the verified B05–B07 repairs, regressions, feature docs, and assistance records into scoped atomic commits on feature/6-draft-withdraw-lifecycle, pushed normally to PR #87, awaited the final GitHub Actions Verification CI run, and prepared/posted the final verification record (tested SHA, PR/CI links, actual results, and failures/skips disclosure) directly on Issue #6 for B08. No force push, merge, or release performed.

## Issue #8 assistance

@oangsa
prompt: /karpathy-guidelines
reflection/output: Applied supplied Karpathy coding discipline guidelines to Issue #8 planning, surgical implementation, and verification.

## Issue #8 assistance

@oangsa
prompt: /caveman
reflection/output: Applied concise communication style preference for user-facing responses while keeping source code, specifications, and documentation in standard prose.

## Issue #8 assistance

@oangsa
prompt: implement

## Type
- Full-stack Feature

## Sprint
- Sprint 2
- Planned primary owner: @oangsa — accountable for both API/DB and UI.
- Planned PR reviewer: @kittipichcha — independent teammate review, never self-review.
- Ownership allocation (2026-11-24): Balanced by existing issue estimates within each remaining sprint: 20 points per person in Sprint 2 and 20 points per person in Sprint 3, totaling 40 points each. #6 remains assigned to @oangsa at the owner's explicit request. The other teammate provides independent PR review. Estimates and frozen product/API/UI contracts are unchanged.
- Rebalance unstarted work if actual effort diverges; estimates do not prove equal actual contributions.

## Features
- `R07` — Request Line Items
- `O16` — Multiple Request Types (admin-configurable)
- `O17` — Priority Levels

## Depends on
- #2

## Scope
- Implement complete backend Domain/Application/Infrastructure/Presentation behavior, Drizzle data changes, shared Zod contracts, and permission validation needed for these features.
- Implement complete React Router 7 frontend routes, shadcn/ui + Tailwind-only UI, states and integration for the same features. Keep public SSR and authenticated client-loaded data isolated; use the owner-approved D-01 stack from #1: Node.js 24, npm Workspaces, root `package-lock.json`, Elysia through `@elysia/node`, TypeScript, Vitest for unit/API/contract/real-PostgreSQL integration tests and Playwright for browser E2E, with OOP/Clean Architecture, PostgreSQL/Drizzle and shared Zod contracts in `packages/contracts`. This runtime/toolchain amendment overrides obsolete engineering runtime wording only; all 54 features, frozen business/API/UI behavior, ownership and effort estimates remain unchanged.
- Implement versioned administrator request-type draft/branch/publish/enable/disable services, shared PublishedRequestType/condition/field schemas, definition graph evaluator and immutable Drizzle version records.
- Deliver `/admin/request-types` and editor with structured field list, up/down ordering, bounded all/any rule builder and shared-evaluator preview; integrate same metadata-driven rendering into requester wizard.
- Add exact decimal line-item calculation/persistence, reusable LineItemsEditor and supported priority in wizard/list/details; retain original form pinning across all consumers.
- Add/update applicable unit, API/contract, real-PostgreSQL integration, security, concurrency and Playwright/E2E tests. Version feature SDS, UI/API/data contract, numbered AC, STS and DoD before implementation; preserve feature traceability and record actual verification evidence in this issue.
- Dependencies are integration prerequisites, not a ban on parallel implementation against the frozen shared contracts. Coordinate shared contract/schema changes and reuse earlier components; keep supporting consumer integrations separate from primary Feature ID ownership.

## Acceptance criteria
- [ ] Authenticated type lookup/search exposes active published metadata; authorized pinned-version GET works without draft leakage. Admin POST `/api/v1/admin/request-types` creates draft; PATCH `/:id/draft` requires expectedVersion; POST `/:id/draft` branches latest immutable publication.
- [ ] POST `/api/v1/admin/request-types/:id/publish` requires expectedVersion/key, returns `201 PublishedRequestType`; concurrent/stale publish cannot create duplicate version. Enable/disable take expectedVersion, preserve history and allow legitimate returned pinned edits/resubmission.
- [ ] Field vocabulary is TEXT/TEXTAREA/DECIMAL/DATE/SELECT/BOOLEAN with localized labels, typed options/bounds and unique keys. Reject unknown/duplicate references, incompatible operator/value, self-reference and cycles across visibility/requiredness before publish.
- [ ] Conditions support EQ/NE/GT/GTE/LT/LTE/IN/PRESENT and bounded all/any; if both groups exist combine their results with AND. Empty provided groups are invalid, missing group contributes true, boolean false is PRESENT.
- [ ] Evaluate dependency graph in order. Hidden field is unset for downstream evaluation and never required; visible field required when base required or requiredWhen true. Browser omits hidden keys; direct draft/submit hidden-key input returns `422 FORM_FIELD_NOT_APPLICABLE`.
- [ ] Server validates stored published definition at runtime in addition to static Zod. New first submission checks active version (`409 FORM_DEFINITION_CHANGED` if stale); submitted/returned versions never silently migrate.
- [ ] Admin field-list supports add/edit/remove/reorder, constrained rule editing, live preview and immutable publish confirmation; nonadmin mutation denied and 422/409 feedback preserves editable draft.
- [ ] Line-item-enabled types accept `{description,quantity,unitAmount}` only as editable authority; server generates IDs, requires positive quantities/nonnegative valid unit amounts, computes exact per-row/total decimal strings and rejects attempted client total override.
- [ ] Monetary types without items may use validated monetaryAmount; competing monetaryAmount and lineItems cannot supply two authorities. Nonmonetary types exclude monetary input; no float arithmetic or currency conversion.
- [ ] Priority LOW/MEDIUM/HIGH/URGENT round-trips across API and wizard/details; unsupported values yield 422. Priority does not grant authorization or arbitrarily override routing.
- [ ] Wizard renders dynamic conditions/labels with English fallback, item row errors and server-confirmed totals, is read-only after submit and supports busy/stale/configuration states. Execute evaluator/contract/real-PG publication and admin-to-requester E2E with recorded evidence.
- [ ] Teammate reviews bounded implementation; feature PR targets `sprint-2-staging`, followed by reviewed promotion to `dev` then release-reviewed `main`. Run applicable typecheck, lint, build and planned tests; record actual commit/environment/results and disclose failures/skips. This planning issue asserts no implementation or passing tests.

## Required branch
`feature/8-configurable-forms-items-priority`

## Traceability
- Features: `R07`, `O16`, `O17`
- Functional requirements: `FR-024`, `FR-033`, `FR-034`
- Business rules: `BR-013`, `BR-014`, `BR-015`, `BR-016`, `BR-017`, `BR-018`, `BR-019`, `BR-020`, `BR-021`, `BR-022`, `BR-031`, `BR-032`, `BR-070`
- Acceptance criteria: `AC-024`, `AC-033`, `AC-034`
- Planned tests: `FT-024`, `FT-033`, `FT-034`; `EP-023`, `EP-024`, `EP-025`, `EP-026`, `EP-027`, `EP-028`, `EP-029`, `EP-030`, `EP-031`, `EP-033`, `EP-035`, `UT-03`, `UT-04`, `UT-05`, `UT-06`, `CT-02`, `CT-03`, `DB-13`, `CX-12`, `SEC-03`, `UI-05`, `UI-07`, `UI-08`, `UI-12`, `E2E-03`, `E2E-08`
- Contracts: `docs/specs/specifications.md` (frozen product v1.0), `docs/specs/api-specs.md` (frozen v1.0.1), `docs/specs/ui-specs.md` (frozen v1.0), `docs/specs/test.md` (planned verification).
- Supporting design/traceability: `docs/specs/srs.md`, `docs/specs/system-sds.md`, `docs/specs/traceability.md`, `docs/sprints/sprint-2.md`, root `AGENTS.md`.
- API paths use `/api/v1` unless explicitly stated otherwise; suffixes within a named endpoint family share its prefix. Preserve frozen contracts over older non-frozen sprint suggestions or scaffold defaults; no additional product behavior is implied.

## Estimated effort
- 8 points (planning estimate, not hours)
- Includes business rules, backend/API, frontend/UI, shared schemas, migrations/data integration, negative/race testing, documentation and integration review. Planned review workload mirrors the other teammate’s owned effort.
reflection/output: Versioned Issue #8 SDS, numbered AC, STS, DoD, and traceability updates before implementation. Implemented shared Zod schemas, definition graph validator (3-color DFS cycle checks across visibility/requiredness), bounded condition/locale evaluator, and BigInt decimal line-item arithmetic in packages/contracts. Added Drizzle schema/migration 0010, migrator/runtime privilege SQL, Clean Architecture RequestType domain/application/repository/routes for draft/branch/publish/enable/disable, and preserved pinned RETURNED edits on disabled types and immutable TypeVersion snapshots. Delivered /admin/request-types list/editor UI with up/down field reordering, constrained rule builder, shared-evaluator live preview, LineItemsEditor/LineItemsSummary, PriorityBadge, wizard/detail integration, and /admin session bootstrap protection. Added unit, OpenAPI contract, real-PostgreSQL concurrency/security, component, and Playwright E2E tests. Recorded actual passing/skipped test counts and repaired failures in docs/features/configurable-forms-items-priority/verification.md; independent @kittipichcha review, PRs, commits, and pushes remain pending explicit authorization.

## Issue #8 assistance

@oangsa
prompt: /scrutinize audit changes with specs, only major edge cases are blocker, only implementation mismatches are blocker
reflection/output: Performed an end-to-end audit of Issue #8 implementation against frozen specifications, OpenAPI, schema constraints, and UI components, identifying blockers in ConditionBuilder IN input editing and GET /api/v1/request-types/:id polymorphic dual-role response handling plus major/nit findings across quantity bounds, cycle error reporting, list filtering, locale fallback, and dialog focus restoration.

## Issue #8 assistance

@oangsa
prompt: fix
reflection/output: Fixed all audit findings: tightened editableLineItemSchema integer bound to 17 digits for PostgreSQL numeric(24,6) roundtrip safety, tracked DFS stack for full 3+ node cycle reporting, removed the polymorphic admin fallback on default GET /api/v1/request-types/:id, aligned create/branch Location headers to ?view=admin, documented ?view=admin and union schemas in RequestRoutes OpenAPI, normalized UUID parameters in RequestService, fixed ConditionBuilder IN interactive editing and incompatible operator/option selectors, updated RequestTypesListPage Published-only filter and Reset filters recovery, preserved unsaved edits on editor Enable/Disable, restored dialog focus, added Thai description/help-text safeguards and shared preferredBrowserLocale helper, added unit/OpenAPI/PostgreSQL/component regression tests, updated SDS/verification docs, and re-verified full workspace checks.

## Issue #8 assistance

@oangsa
prompt: <html>
reflection/output: Received an incomplete split HTML wrapper prompt before PR #88 blocking findings arrived; read existing branch context and awaited the full blocking-findings message.

## Issue #8 assistance

@oangsa
prompt: <body>
<!--StartFragment--><div><div></div><div><div><h2><span><strong>PR #88 — Blocking Findings</strong></span></h2><div><div>
ID | Blocking finding | Requirement | Required fix
-- | -- | -- | --
B01 — P1 | Stored published definitions are not fully validated at runtime. | CF-AC-06, BR-016/017 | Apply Zod and semantic graph validation before using stored definitions in requester operations. Reject invalid configurations without mutation.
B02 — P1 | Explicit null, empty or whitespace values can bypass field-type validation. | CF-AC-03/05, BR-017, API §6.4 | Distinguish omitted fields from supplied invalid values. Return 422 for incompatible values while preserving incomplete draft support.
B03 — P1 | Inherited JavaScript properties such as constructor can incorrectly activate conditional fields. | CF-AC-04/05, BR-015/018 | Use own-property-safe access and prototype-free value storage. Ensure hidden dependencies are always treated as unset.
B04 — P2 | The IN condition builder incorrectly splits valid values containing commas and cannot preserve all supported literals. | CF-AC-04/07, UI §11.3 | Replace comma-separated input with typed membership controls for each field kind.
B05 — P2 | Monetary values lack the required localized currency formatting. | R07, UI §8.4 | Implement locale-aware currency formatting without converting canonical decimal strings to floating-point numbers.
B06 — P2 | E2E tests do not verify rejection of missing conditionally required fields. | CF-AC-11, AC-033, E2E-03, UI-07 | Extend existing E2E tests to verify validation errors, focus behavior, server rejection and absence of database mutation.

</div></div><p><span><span><strong>Merge decision:</strong></span></span><span> Changes requested — 3 P1 and 3 P2 blockers.</span></p><p><span><span><strong>Additional merge gate:</strong></span></span><span> Update STS, DoD, traceability, verification evidence and Issue #8 after remediation.</span></p><p><span><span><strong>Scope restriction:</strong></span></span><span> Do not implement the complete resubmission lifecycle in this PR; it belongs to Issue #7.</span></p><p><span><span><strong>Review limitation:</strong></span></span><span> These findings are based on the inspected source code and CI evidence. An exhaustive local review remains unverified.</span></p></div></div></div><div></div><!--EndFragment-->
</body>
</html>
reflection/output: Remediated PR #88 blocking findings B01–B06 without implementing Issue #7's full resubmission lifecycle or committing/pushing/posting externally: added assertPublishedDefinition runtime Zod + semantic graph validation across requester reads and mutations (409 CONFIGURATION_INCOMPLETE, zero mutation), distinguished omitted draft keys from explicit null/empty/whitespace field inputs (422 VALIDATION_ERROR / INVALID_VALUE), added own-property-safe helpers and prototype-free Object.create(null) field storage across contracts/backend/wizard/preview (with plain own-property conversion at Drizzle persistence boundaries), replaced comma-splitting IN inputs in ConditionBuilder with typed membership controls per field kind, added BigInt + Intl.NumberFormat.formatToParts locale-aware currency formatting in formatMoney across LineItemsEditor/LineItemsSummary/RequestWizard/RequestResult, and extended unit/contract/PostgreSQL/component/E2E regressions (including client focus, aria-invalid, server 422 rejection, and zero DB mutation on missing conditionally required fields). Updated feature SDS, STS, DoD, traceability, verification.md, and prepared issue-comment.md. Verified npm run check (51 files / 468 tests, typecheck, lint, builds), fresh test:initialization (1/1), seeded RUN_BUILT_HTTP_SMOKE=1 test:integration (11 files / 115 tests), test:e2e (44 Chromium tests), test:release (13/13), and git diff --check all passed with zero skips.

## Issue #8 assistance

@oangsa
prompt: commit and push
reflection/output: Fetched feature/8-configurable-forms-items-priority, verified HEAD matches origin, packaged the verified PR #88 B01–B06 fixes, regression tests, and merge-gate documentation into five scoped atomic commits, verified clean diff checks, and pushed normally to origin/feature/8-configurable-forms-items-priority without force-push, merge, or external issue posting.

## Issue #9 assistance

@oangsa
prompt: $karpathy-guidelines $caveman
reflection/output: Applied the requested minimal-change, explicit-assumption and verification guidelines with concise communication throughout Issue #9 implementation.

## Issue #9 assistance

@oangsa
prompt: ## Type
- Full-stack Feature

## Sprint
- Sprint 2
- Planned primary owner: @oangsa — accountable for both API/DB and UI.
- Planned PR reviewer: @kittipichcha — independent teammate review, never self-review.
- Ownership allocation (2026-11-24): Balanced by existing issue estimates within each remaining sprint: 20 points per person in Sprint 2 and 20 points per person in Sprint 3, totaling 40 points each. #6 remains assigned to @oangsa at the owner's explicit request. The other teammate provides independent PR review. Estimates and frozen product/API/UI contracts are unchanged.
- Rebalance unstarted work if actual effort diverges; estimates do not prove equal actual contributions.

## Features
- `R09` — Conditional Approval Rules
- `O10` — Reviewer Assignment Management
- `O18` — Budget Limit Validation
- `O19` — Department-based Routing

## Depends on
- #4
- #8

## Scope
- Implement complete backend Domain/Application/Infrastructure/Presentation behavior, Drizzle data changes, shared Zod contracts, and permission validation needed for these features.
- Implement complete React Router 7 frontend routes, shadcn/ui + Tailwind-only UI, states and integration for the same features. Keep public SSR and authenticated client-loaded data isolated; use the owner-approved D-01 stack from #1: Node.js 24, npm Workspaces, root `package-lock.json`, Elysia through `@elysia/node`, TypeScript, Vitest for unit/API/contract/real-PostgreSQL integration tests and Playwright for browser E2E, with OOP/Clean Architecture, PostgreSQL/Drizzle and shared Zod contracts in `packages/contracts`. This runtime/toolchain amendment overrides obsolete engineering runtime wording only; all 54 features, frozen business/API/UI behavior, ownership and effort estimates remain unchanged.
- Implement conditional published policy resolution by type/trusted department/exact amount, versioned reviewer assignment mappings and hard monetary ceiling services/contracts/migrations integrated with submit/resubmit transaction.
- Deliver admin approval-policy, reviewer-assignment and budget-policy pages with eligible lookups, draft/publish/version controls, explicit priority and routing explanation; reuse shared forms/collections.
- Use seeded users/departments before general account management arrives. Own configuration and selection; staged execution/approver display remains with two-stage issue and no balance ledger is added.
- Add/update applicable unit, API/contract, real-PostgreSQL integration, security, concurrency and Playwright/E2E tests. Version feature SDS, UI/API/data contract, numbered AC, STS and DoD before implementation; preserve feature traceability and record actual verification evidence in this issue.
- Dependencies are integration prerequisites, not a ban on parallel implementation against the frozen shared contracts. Coordinate shared contract/schema changes and reuse earlier components; keep supporting consumer integrations separate from primary Feature ID ownership.

## Acceptance criteria
- [ ] Admin POST `/api/v1/admin/approval-policies` creates draft; PATCH `/:id/draft` uses expectedVersion; POST `/:id/draft` branches published version; POST `/:id/publish` takes expectedVersion/key and returns `201` immutable ApprovalPolicyDTO; disable affects future cycles only.
- [ ] Policy defines code, numeric priority, typeId, optional departmentId/minAmount/maxAmount and 1–2 stages with reviewerAssignmentKeys and business-minute SLA default 480. Third stage or ANY/quorum policy is rejected.
- [ ] Resolver evaluates applicable published type/department/amount predicates and chooses highest numeric priority. Equal highest tie returns `409 AMBIGUOUS_APPROVAL_POLICY`; no route returns `409 CONFIGURATION_INCOMPLETE`; neither partially submits.
- [ ] POST/search/PATCH `/api/v1/admin/reviewer-assignments` expose AssignmentRuleDTO with stable key, optional department, reviewerUserIds, isActive/version; validate active eligible non-self reviewers at resolution and snapshot actual cycle slots.
- [ ] `POST /api/v1/reviewers/eligible/search` is admin-only lookup; admin config permission provides minimum identity/routing metadata and never grants confidential request read/vote authority.
- [ ] POST/search/PATCH `/api/v1/admin/budget-policies` manage BudgetPolicyDTO with exact maxAmount, type/department and active/version. Resolve one most-specific active limit: department-specific overrides type-wide.
- [ ] Amount below/at ceiling accepted when other rules pass; above ceiling returns `422 BUDGET_LIMIT_EXCEEDED`. Additional stages derive from approval thresholds, with no remaining balance, funds mutation or payment accounting.
- [ ] Initial submit uses trusted admin-assigned department; returned resubmit keeps historical department/form and resolves current policy for new amount. Mapping/policy updates do not retroactively rewrite in-flight snapshots.
- [ ] Missing/inactive/self-only reviewer in any required slot returns `409 CONFIGURATION_INCOMPLETE`, leaving DRAFT/RETURNED and no orphan cycle/audit/notification; first stage cannot hide an invalid later-stage mapping.
- [ ] Admin UI provides eligible lookup, stage/ALL labels, priority/tie warning, clear ceiling explanation and 422/409 feedback; previews are local explanation without inventing a backend simulation endpoint.
- [ ] Verify nonadmin denial, stale/concurrent publication and resolver/amount boundaries with shared/API/real-PostgreSQL tests and full admin configure-to-submit E2E; retain audit/traceability/evidence in issue.
- [ ] Teammate reviews bounded implementation; feature PR targets `sprint-2-staging`, followed by reviewed promotion to `dev` then release-reviewed `main`. Run applicable typecheck, lint, build and planned tests; record actual commit/environment/results and disclose failures/skips. This planning issue asserts no implementation or passing tests.

## Required branch
`feature/9-policies-routing-budget`

## Traceability
- Features: `R09`, `O10`, `O18`, `O19`
- Functional requirements: `FR-026`, `FR-031`, `FR-035`, `FR-036`
- Business rules: `BR-018`, `BR-021`, `BR-023`, `BR-024`, `BR-025`, `BR-031`, `BR-035`, `BR-036`, `BR-045`, `BR-048`, `BR-054`
- Acceptance criteria: `AC-026`, `AC-031`, `AC-035`, `AC-036`
- Planned tests: `FT-026`, `FT-031`, `FT-035`, `FT-036`; `EP-022`, `EP-049`, `EP-050`, `EP-051`, `EP-052`, `EP-053`, `EP-054`, `EP-055`, `EP-056`, `EP-057`, `EP-058`, `EP-059`, `EP-060`, `UT-06`, `UT-07`, `API-08`, `DB-03`, `DB-04`, `DB-07`, `DB-13`, `CX-12`, `SEC-04`, `UI-13`, `E2E-08`
- Contracts: `docs/specs/specifications.md` (frozen product v1.0), `docs/specs/api-specs.md` (frozen v1.0.1), `docs/specs/ui-specs.md` (frozen v1.0), `docs/specs/test.md` (planned verification).
- Supporting design/traceability: `docs/specs/srs.md`, `docs/specs/system-sds.md`, `docs/specs/traceability.md`, `docs/sprints/sprint-2.md`, root `AGENTS.md`.
- API paths use `/api/v1` unless explicitly stated otherwise; suffixes within a named endpoint family share its prefix. Preserve frozen contracts over older non-frozen sprint suggestions or scaffold defaults; no additional product behavior is implied.

## Estimated effort
- 8 points (planning estimate, not hours)
- Includes business rules, backend/API, frontend/UI, shared schemas, migrations/data integration, negative/race testing, documentation and integration review. Planned review workload mirrors the other teammate’s owned effort.
reflection/output: Versioned Issue #9 feature SDS/API/UI/data design, numbered PRB acceptance criteria, STS and DoD before implementation. Implemented strict shared Zod schemas; Clean Architecture admin configuration endpoints; policy draft/branch/publish/disable with expectedVersion, durable idempotency and immutable published content; versioned reviewer groups and hard ceilings with transactional audit; Drizzle migrations 0011–0013 and runtime/migrator grants; all-stage non-self reviewer validation and exact conditional/ceiling resolution integrated with initial submission. Added React Router admin policy/mapping/ceiling pages with paged eligible lookups, filters, local routing explanation, ALL labels, 409/422 feedback and mobile layouts. Preserved per-stage accepted snapshots and added the owner-selected Issue #7 historical department/form integration seam without implementing its lifecycle. Verified 479 unit/API/contract/component tests, 124 real-PostgreSQL tests including HTTP smoke, fresh migrations/initialization (1 test), all 45 Chromium E2E tests and 13 release tests, plus typecheck/lint/build; repaired development failures and documented actual evidence. Changes remain uncommitted; independent teammate review and authorized commits/PRs/promotions are pending.

## Issue #9 assistance

@oangsa
prompt: what you asked again?
reflection/output: Restated the scope choice between a bounded Issue #9 integration seam and implementing the missing Issue #7 return/resubmit lifecycle; recommended preserving Issue #9 ownership.

## Issue #9 assistance

@oangsa
prompt: 1
reflection/output: Honored option 1: kept Issue #9 scoped and implemented/tested current-policy resolution using the persisted historical department and pinned form. Full return/resubmit lifecycle remains Issue #7. Continued UI, testing and evidence work for Issue #9.

## Issue #9 assistance

@oangsa
prompt: 1
reflection/output: Finalized the selected bounded Issue #9 scope. Final npm run check passed with 479 tests and all typecheck/lint/build checks; fresh CI-order PostgreSQL tests passed 124/124 and full Chromium passed 45/45; initialization passed 1/1 and release tests 13/13. Final targeted Chromium follow-up passed actual dark-token and reduced-motion checks. Recorded actual evidence in Issue #9 at https://github.com/oangsa/approval-system/issues/9#issuecomment-7153135001 as requested in the implementation scope. No commit, push, PR, merge, release or teammate self-review was performed.

## Issue #9 assistance

@oangsa
prompt: $caveman commit push and open pr to sprint-2-staging with issue 9 closing in the pr body.
reflection/output: Reviewed the pending Issue #9 changes, ran workspace verification, and organized scoped commits for specifications, shared contracts, backend configuration and routing, frontend administration, and verification records. User authorized commits, push, and a PR targeting sprint-2-staging with Closes #9; independent teammate review and later promotions remain required.

## Issue #9 assistance

@oangsa
prompt: /caveman
reflection/output: Applied concise communication style preference for user-facing responses while keeping source code, specifications, and documentation in standard prose.

## Issue #9 assistance

@oangsa
prompt: /karpathy-guidelines
fix

## Review — PR #90

**Verdict: REQUEST CHANGES**

Reviewed commit: `f53e955d947b70f6efabb3e47a0553388962f998`

The implementation is largely compliant with Issue #9 and the frozen product/API/UI contracts. Only implementation mismatches and major edge cases are considered blocking.

### [P1] Reviewer assignment keys are mutable despite the stable-key contract

**Affected features:** O10, R09, O19

**Locations:**
- `packages/contracts/src/policies.ts:35–37`
- `apps/api/src/Applications/Policies/ConfigurationService.ts:113–128`
- `apps/api/src/Infrastructures/Database/Repositories/ConfigurationRepository.ts:67–70`
- `apps/web/app/modules/admin/policies/ConfigurationListPage.tsx:156–159`

The PATCH schema allows changing an existing assignment key. The application service, repository and UI all permit this operation.

Published policies reference stable `reviewerAssignmentKeys`. Renaming an existing mapping can therefore invalidate published routing references or unexpectedly cause resolution to fall back to a global mapping with different reviewers.

**Required changes:**
- Preserve assignment keys after creation.
- Reject key changes at the backend.
- Make the key read-only when editing an existing assignment.
- Preserve optimistic concurrency and audit behavior.
- Add regression tests verifying that rejected renames do not alter mapping identity, published references or future routing.

### Non-blocking observations

- Full return/resubmit lifecycle remains with Issue #7 according to the owner-approved scope separation. The historical routing integration seam is implemented and tested.
- No additional blockers were identified in the inspected policy resolution, budget validation, reviewer eligibility, transactional submission, authorization or concurrency behavior.
- Remote GitHub Verification workflow passed.
- Independent teammate review remains required.

### Conclusion

Resolve the single P1 finding and rerun the applicable regression tests. No architectural redesign, feature expansion or unrelated refactoring is required.
reflection/output: Remediated the PR #90 P1 finding by making reviewer assignment keys immutable after creation: separated `patchAssignmentRuleSchema` from `key` in `packages/contracts/src/policies.ts`, validated update inputs against `patchAssignmentRuleSchema` while preserving `before.key`, optimistic `expectedVersion` checks, and `ASSIGNMENT_UPDATED` audit logging in `ConfigurationService.Assignment`, guarded `onConflictDoUpdate` against `assignment_key` changes in `ConfigurationRepository.SaveAssignment`, removed `assignment_key` from `GRANT UPDATE` in `deploy/runtime-grants.sql`, added `saveAssignment` TypeScript overloads in `apps/web/app/services/configurationService.ts`, and made the edit dialog key input `readOnly` while omitting `key` from update payloads in `ConfigurationListPage.tsx`. Added contract, OpenAPI, component, real-PostgreSQL (rename rejection, preserved identity/references/routing, concurrency, audit, and runtime privileges), and Playwright E2E regression tests; updated Issue #9 SDS, AC, STS, and verification records. Verified `npm run check` (typecheck, lint, 54 files / 480 tests, builds), `NODE_ENV=test RUN_BUILT_HTTP_SMOKE=1 npm run test:integration` (12 files / 125 tests), targeted `e2e/policies-routing-budget.spec.ts` (1/1), `npm run test:release` (13/13), and `git diff --check` all passed; full 45-test E2E and standalone `test:initialization` were not rerun. No commits, pushes, or external comments were performed.

## Issue #9 assistance

@oangsa
prompt: /karpathy-guidelines
reflection/output: Activated Karpathy coding guidelines (explicit assumptions, minimal surgical changes, and verifiable execution criteria) for the session and deferred recording until confirming the active issue and branch workflow.

## Issue #9 assistance

@oangsa
prompt: <html>
<body>
<!--StartFragment--><div><div></div><div><div><h2><span><strong>PR #90 — Blocking Findings</strong></span></h2><div><div>
ID | Blocking finding | Violated requirement | Where to fix | Required fix | Acceptance condition
-- | -- | -- | -- | -- | --
B01 | Missing concurrent policy publication versus request submission test. Existing tests cover concurrent publication and mapping updates, but not publication versus submission directly. | Issue #9 AC-11, PRB-AC-09, CX-12, BR-024, BR-045 | apps/api/tests/postgres/configuration.test.ts, sts.md | Add a real PostgreSQL integration test that publishes policy v2 while a requester submits a request using independent transactions. | The accepted cycle contains either a complete v1 or v2 snapshot, with no mixed stages, reviewers, or duplicate side effects.
B02 | Verification evidence is inconsistent and not explicitly tied to the current implementation revision. PR reports 479/124 tests, while the latest verification records report 480/125 tests. | Issue #9 AC-12, PRB-AC-10, AGENTS.md testing rules | verification.md, dod.md, PR #90 description, Issue #9 | Run applicable verification against the final implementation revision or provide equivalent CI evidence. Synchronize all verification records with the actual results. | Consistent test counts, tested commit SHA, environment, commands, results, and disclosed skips or failures across all records.

</div></div></div><div></div><!--EndFragment-->
</body>
</html>
reflection/output: Resolved PR #90 B01 and B02 with explicit user authorization for scoped commits, branch push, and PR #90 / Issue #9 synchronization. Added the `CX-12/PRB-AC-09` real multi-connection PostgreSQL integration test in `apps/api/tests/postgres/configuration.test.ts` racing policy v2 publication (`observer.connection`) against request submission (`database.connection`) across unscripted concurrent runs and lock-held interleavings, verifying both complete `v1` and complete `v2` cycle/stage/slot/approver snapshots occur with zero mixed stages/reviewers or duplicate versions, cycles, audits, or outbox events, and updated `docs/features/policies-routing-budget/sts.md`. Committed the implementation/test revision at `2e5f19d575b93ec9b2f8f792e3a264e85ecd7e87` and executed the full CI-order verification suite against it (`npm run check`: 54 files / 480 tests passed; `npm run test:release`: 13/13 passed; fresh `db:test:migrate`, `test:initialization`: 1/1 passed, `db:test:seed`, `RUN_BUILT_HTTP_SMOKE=1 npm run test:integration`: 12 files / 126 tests passed, `npm run test:e2e`: 45/45 passed; `git diff --check` passed; zero failures or skips). Synchronized `verification.md`, `dod.md`, `issue-comment.md`, PR #90 description, and Issue #9 comment `#issuecomment-7153135001` with the tested commit SHA, counts, environment, commands, and disclosures, then pushed `feature/9-policies-routing-budget` for independent `@kittipichcha` review.

## Issue #9 assistance

@oangsa
prompt: commit and push
reflection/output: Verified `feature/9-policies-routing-budget` already contained scoped commits `2e5f19d` (`test(policies): cover concurrent policy publish and request submit`) and `a8c232c` (`docs(policies): synchronize verification records for PR #90`) synced with `origin` with passing GitHub Actions `Verification` checks on PR #90; recorded this prompt in `ai_use.md`, committed, and pushed so the branch remains clean and synchronized with `origin`.

## Issue #11 assistance

@kittipichcha
prompt: Could you plan for this [https://github.com/oangsa/approval-system/tree/feature%2F11-sprint-2-full-stack-reporting-dashboards-timeline](https://github.com/oangsa/approval-system/tree/feature%2F11-sprint-2-full-stack-reporting-dashboards-timeline) [https://github.com/oangsa/approval-system/issues/11](https://github.com/oangsa/approval-system/issues/11) and then implement, test and review it. You are an orchestrator agent please spawn and mange your sub agent
reflection/output: Planned Issue #11 against frozen requirements and coordinated bounded planning, implementation and independent review agents. Implemented shared role-safe dashboard/report contracts, authorized PostgreSQL projections, dashboard/report screens and accessible persisted audit history. Recorded actual checks and resolved date validation and test defects; final pre-publication verification passed 418 unit/API/contract/component tests, 106 PostgreSQL tests and 35 browser tests. Human teammate review remained separate.

## Issue #11 assistance

@kittipichcha
prompt: I open docker for u now
reflection/output: Used the repository Docker test database with guarded loopback workflow_test, versioned migrations and synthetic fixtures for PostgreSQL and browser verification; no production data was used.

## Issue #11 assistance

@kittipichcha
prompt: continue
reflection/output: Resumed implementation verification after an account limit interruption, completed the recorded code/database/browser checks and fresh agent review, and left the changes uncommitted pending separate publication authorization.

## Issue #11 assistance

@kittipichcha
prompt: commit and push then pr for me
reflection/output: Prepared seven scoped feature commits and portable sanitized verification logs. Refreshed sprint-2-staging, preserved its new draft/withdrawal work through an ordinary synchronization merge, and retained both documentation additions when resolving conflicts. Publication verification and PR creation are recorded separately; no force push or release is authorized.

## Issue #11 assistance

@kittipichcha
prompt: continue
reflection/output: Resumed authorized publication after automatic approval review was unavailable. Retried through the approval mechanism, completed the scoped commits and staging synchronization, and reran verification before normal push and a feature PR targeting sprint-2-staging.

## Issue #11 assistance

@kittipichcha
prompt: continue
reflection/output: Completed the authorized normal push and PR #89, integrated concurrent staging PR #88 through a normal merge, and requested @oangsa review. Recorded the independent integration review, passing Linux CI steps and unresolved Windows component-test timeouts without weakening checks. No merge or release was performed.

## Issue #11 assistance

@kittipichcha
prompt: Could you plan and implement fix for this pr [https://github.com/oangsa/approval-system/pull/89](https://github.com/oangsa/approval-system/pull/89)
reflection/output: Inspected PR #89 and its changes-requested review against local HEAD 7c55bfca43ae360c82f3c1d4cfa8dd2fd23c021c. Coordinated a bounded plan and implementation for P1-01, causal ordering of equal-timestamp timeline events before pagination, with regression checks and independent review. Actual outcomes are recorded in the feature verification document. The three explicitly non-blocking observations remain outside this fix. No commit, push, PR comment, merge or release is authorized by this request.

## Issue #11 assistance

@kittipichcha
prompt: "you are orchestrator agent so please spawn and coordinate it "
reflection/output: Delegated read-only fix planning to the planning agent and coordinated separate implementation and review responsibilities, preserving repository instructions and the reviewed PR baseline. Agent verification does not substitute for teammate approval.

## Issue #11 assistance

@kittipichcha
prompt: review all blocker that could occur -> fix it then commit and push
reflection/output: Started a fresh full-PR review against sprint-2-staging, including the local causal timeline correction, using sequential requirements, defect, standards, security-boundary, test and evidence passes. This prompt separately authorizes scoped commits and a normal push of verified fixes to the existing PR branch. Confirmed findings, corrections, verification outcomes and publication status are recorded in the feature review and verification documents; teammate approval and merge/release remain separate gates.


## Issue #9 assistance

@oangsa
prompt: I want you to pull from sprint-2-staging
reflection/output: Fetched `origin` and initiated `git pull --no-rebase origin sprint-2-staging` (`e3816c0af4a80c302cf0fc6e30bb4e3cdd1fa006`, PR #89 reporting/dashboard/timeline merge) into `feature/9-policies-routing-budget`. Resolved merge conflicts while preserving both features across `packages/contracts/src/index.ts`, `apps/api/src/Presentations/Application.ts`, `apps/api/src/Presentations/createApplication.ts` (including both `reporting` and `configuration` preflight guards and route registrations), `apps/api/src/index.ts`, `apps/web/tests/components/shell.test.tsx`, and `ai_use.md`, and updated the two positional `createApplication(...)` calls in `apps/api/tests/postgres/configuration.test.ts` to match the 9-parameter signature. Verified the merged tree with `npm run check` (60 files / 501 tests passed), `npm run test:release` (13/13 passed), fresh PostgreSQL `db:test:migrate` + `test:initialization` (1/1 passed) + `db:test:seed` + `RUN_BUILT_HTTP_SMOKE=1 npm run test:integration` (13 files / 143 tests passed) + `npm run test:e2e` (49/49 passed), with zero failures or skips, and completed the local merge commit without pushing.

## Issue #9 assistance

@oangsa
prompt: make sure you pull form origin/sprint-2-staging not the local one
reflection/output: Confirmed the pull merged remote-tracking `origin/sprint-2-staging` (`e3816c0af4a80c302cf0fc6e30bb4e3cdd1fa006`) rather than the older local `sprint-2-staging` branch (`bdab39b`).

## Issue #9 assistance

@oangsa
prompt: push
reflection/output: Synchronized `verification.md`, `dod.md`, `issue-comment.md`, `ai_use.md`, PR #90 description, and Issue #9 comment `#issuecomment-7153135001` with the tested merged revision `7238a20ae1451f87ea5b89d14058966d09337908` (`60` files / `501` Vitest, `13` release, `1` initialization, `13` files / `143` PostgreSQL, `49` Playwright Chromium E2E, `0` failed, `0` skipped), committed `docs(policies): synchronize post-merge verification records`, and pushed `feature/9-policies-routing-budget` to `origin`.

## Issue #7 assistance

@kittipichcha
prompt: plan and implement this issue [https://github.com/oangsa/approval-system/issues/7](https://github.com/oangsa/approval-system/issues/7) for this branch feature/7-sprint-2-full-stack-return-revision-resubmission. U are an orchestrator agent so please spawn an agent to plan, implement, fix and review and fix then commit push and make pr 
reflection/output: Coordinating delegated planning, implementation, fixes and independent agent review for M11/R02/R03/R04/R11 on the requested feature branch, starting from origin/sprint-2-staging at 7238b5e. Scoped commits, push and a feature PR are explicitly authorized. Actual verification and publication outcomes will be recorded in docs/features/return-revision-resubmission/verification.md; independent teammate review and subsequent promotions remain separate gates.

## Issue #7 assistance

@kittipichcha
prompt: checck the current progess and continue from what you left off
reflection/output: Resumed the authorized issue #7 work, inspected preserved implementation and interrupted verification, and delegated browser-failure diagnosis and an independent full-scope review. Continuing final checks, bounded fixes, scoped commits, push and a PR to sprint-2-staging; actual outcomes are recorded in the feature verification document.

## Issue #7 assistance

@kittipichcha
prompt: Read the current plan and progress then continue from it then commit and push
reflection/output: Resumed issue #7 from the preserved plan and verification records, re-verified the final uncommitted tree end to end (typecheck, lint, 526 Vitest, 180 real-PostgreSQL integration, build, 51 Playwright browser journeys, all passing), inspected desktop/mobile screenshots, restored an unrelated trailing-whitespace change, and recorded the final verified results in docs/features/return-revision-resubmission/verification.md. Then created scoped commits and pushed the feature branch; independent teammate review and staged promotions remain separate gates.

## Issue #10 assistance

@kittipichcha
prompt: Implement this for me [https://github.com/oangsa/approval-system/issues/10](https://github.com/oangsa/approval-system/issues/10) for this branch feature/10-sprint-2-full-stack-two-stage-parallel-approvals, u are an orchestrator agent please spawn and handle subagent 
reflection/output: Coordinated delegated planning, implementation, test-fixture repairs and independent review for R08/R10/O13 on the requested branch from e011d1a. Documented feature contracts before source edits; implemented ordered/parallel ALL approvals, participant-only approver summaries, activation timestamp/outbox seam and progress UI. Verified typecheck, lint, build, 534 ordinary tests (documented local 20-second allowance), 191 real-PostgreSQL tests, 52 Playwright browser tests and 13 release-tool tests. Recorded initial failures, corrections, model/reasoning escalations, isolated environment, source hashes and review in docs/features/two-stage-parallel-approvals/. No commit, push, PR publication, deployment or teammate approval was performed.

## Issue #10 delivery assistance

@kittipichcha
prompt: Could you read the current plan and implement and commit and push and pr for me
reflection/output: Read docs/features/two-stage-parallel-approvals/plan.md and the surrounding contracts, verification and review records, confirmed the working tree still matched the reviewed source manifest with zero hash mismatches, and re-ran every planned gate locally (typecheck, lint, 534 ordinary tests in 63 files, 191 real-PostgreSQL integration tests, build, 13 release-tool tests, the focused two-stage browser journey and the full 52-test Playwright regression) with no failures or skips. Then split the uncommitted tree into scoped commits, correcting two commits that had picked up a UTF-8 byte-order mark in the subject before pushing, and opened the pull request against sprint-2-staging. Teammate review and promotion to dev and main remain separate gates.

## Issue #10 delivery assistance

@kittipichcha
prompt: continue then commit and push and pr 
reflection/output: Inspected the current clean branch and existing seven scoped commits, verified GitHub PR #92 is already open against sprint-2-staging with remote head matching local 4e2ca4334fc502b94c7292c45d3ca0cb05140470, and rechecked all 27 reviewed source/test/configuration hashes with zero mismatches. Prepared a documentation-only delivery follow-up and reused the existing PR. Prior test results remain historical verification of unchanged source; application tests were not repeated for this documentation-only continuation. Human teammate review, merge and release promotion remain separate gates.

## Issue #10 blocker assistance

@kittipichcha
prompt: Have you resolve the blocking? if not fix it
reflection/output: Retrieved PR #92 submitted reviews and confirmed the missed P1: original reviewer tuple matching rejected supported reassignment, including a WAITING future slot. Delegated bounded diagnosis, test-first implementation and fresh independent review. Changed validation to preserve required per-stage/key counts while authorizing the effective persisted reviewer; retained identity, eligibility, self/version, locking, audit and immutable snapshot guarantees. Real PostgreSQL RED reproduced three failures; all seven new regressions then passed. Final verification passed 534 ordinary tests with one worker and the documented timeout allowance, 198 PostgreSQL tests, 52 browser tests, 13 release-tool tests, typecheck, lint and build. Disclosed the initial known frontend flake and incorrect-CWD listener failure. Fresh local review approved with no findings; prepared the tested repair for PR #92. No reassignment endpoint or schema was added. The submitted human CHANGES_REQUESTED review remains pending teammate re-review.

## Issue #12 assistance

@oangsa
prompt: what about sprint 3 flow
reflection/output: Checked live Sprint 3 issue ownership and dependencies for #12–#17. Recommended oangsa #12 then #14 then #16, and kittipichcha #13 then #15 then #17, assuming required earlier-sprint integrations are available. Identified #17's integration dependency on #12 and #11, #14's dependencies on #9 and #10, #15's dependency on #10, and the shared admin routing search coordination between #14 and #15 without imposing a dependency cycle. Existing assignments remain 20 estimated points per person. Created a local chore branch to append this required assistance record instead of developing on sprint-3-staging; no commit, push or GitHub mutations.

## Issue #12 assistance

@oangsa
prompt: I want you to moved this change in to branch feature/12-request-search-filter-pagination then make it up-to-date with branch sprint-3-staging
reflection/output: Fetched origin, preserved the uncommitted Sprint 3 assistance record in a temporary stash and a backup patch, switched to feature/12-request-search-filter-pagination, and fast-forwarded it from 23c30f9 to the fetched origin/sprint-3-staging at 3ad347c. Restored the assistance record without conflicts and appended this prompt. Verified the feature branch matches the fetched staging commit and the only working-tree change is the appended ai_use.md records. No new commit or push; application tests were not rerun because this was a clean fast-forward to existing staging code plus documentation only.

## Issue #12 assistance

@oangsa
prompt: move current change to git fetch origin
git checkout feature/12-request-search-filter-pagination-v2

Idk how we got feature/12-request-search-filter-pagination from sprint 1
reflection/output: Fetched origin and switched to the new local feature/12-request-search-filter-pagination-v2 branch tracking its origin counterpart at 3ad347c, preserving all uncommitted ai_use.md additions. The prior assistance record explains that the older feature branch had been reused and fast-forwarded locally from 23c30f9 to sprint-3-staging; its remote tracking branch remained behind. Verified the v2 branch has no committed divergence from origin and only ai_use.md is modified. No commit or push; application checks were not rerun for this branch switch and documentation-only change.

## Issue #12 assistance

@oangsa
prompt: Implement

## Type
- Full-stack Feature

## Sprint
- Sprint 3
- Planned primary owner: @oangsa — accountable for both API/DB and UI.
- Planned PR reviewer: @kittipichcha — independent teammate review, never self-review.
- Ownership allocation (2026-11-24): Balanced by existing issue estimates within each remaining sprint: 20 points per person in Sprint 2 and 20 points per person in Sprint 3, totaling 40 points each. #6 remains assigned to @oangsa at the owner's explicit request. The other teammate provides independent PR review. Estimates and frozen product/API/UI contracts are unchanged.
- Rebalance unstarted work if actual effort diverges; estimates do not prove equal actual contributions.

## Features
- `R12` — Search Requests
- `R13` — Status & Date Filters
- `R14` — Sorting & Pagination

## Depends on
- #3
- #4

## Scope
- Implement complete backend Domain/Application/Infrastructure/Presentation behavior, Drizzle data changes, shared Zod contracts, and permission validation needed for these features.
- Implement complete React Router 7 frontend routes, shadcn/ui + Tailwind-only UI, states and integration for the same features. Keep public SSR and authenticated client-loaded data isolated; use the owner-approved D-01 stack from #1: Node.js 24, npm Workspaces, root `package-lock.json`, Elysia through `@elysia/node`, TypeScript, Vitest for unit/API/contract/real-PostgreSQL integration tests and Playwright for browser E2E, with OOP/Clean Architecture, PostgreSQL/Drizzle and shared Zod contracts in `packages/contracts`. This runtime/toolchain amendment overrides obsolete engineering runtime wording only; all 54 features, frozen business/API/UI behavior, ownership and effort estimates remain unchanged.
- Extend authorized requests/reviewer task queries with shared bounded search/filter/sort/page contracts, exact X-Pagination transport and intentional PostgreSQL indexes.
- Complete reusable DataTable collection controls, URL query state, debounced search, status/date filter chips and page/sort controls; render same authorized data/actions as desktop table or mobile cards.
- Maintain owner/reviewer scope before filtering/counting and reuse existing collection/transport primitives; do not add alternative GET query endpoints.
- Add/update applicable unit, API/contract, real-PostgreSQL integration, security, concurrency and Playwright/E2E tests. Version feature SDS, UI/API/data contract, numbered AC, STS and DoD before implementation; preserve feature traceability and record actual verification evidence in this issue.
- Dependencies are integration prerequisites, not a ban on parallel implementation against the frozen shared contracts. Coordinate shared contract/schema changes and reuse earlier components; keep supporting consumer integrations separate from primary Feature ID ownership.

## Acceptance criteria
- [ ] POST `/api/v1/requests/search` and `/api/v1/approval-tasks/search` use pageNumber/pageSize/search/searchTerm/orderBy, return direct arrays and truthful X-Pagination exposed by approved CORS.
- [ ] Request text search allowlists requestNumber/title; search conditions combine AND, comma-separated allowlisted searchTerm fields combine OR, both groups combine AND. Queue fields remain its own narrower allowed task attributes.
- [ ] Status and UTC date filters honor requested EQUAL/GREATEROREQUAL/LESSEROREQUAL etc. boundary operators; UI Bangkok date presentation does not alter wire instants/calendar-only values.
- [ ] One allowlisted sort field plus asc/desc uses stable UUID tiebreaker, giving deterministic equal-value/page-boundary results. Pages are 1-based; adopt documented default size 20/max100 unless recorded compatible default adjustment.
- [ ] Bad fields/operators, hidden joins/raw SQL paths, malformed dates/page sizes/sort or unbounded query return `422 VALIDATION_ERROR` without query injection or private schema disclosure.
- [ ] Authorization applies before result filtering, totalCount and pagination. Client requesterId/departmentId cannot widen visibility; foreign owner/task data and counts never leak.
- [ ] Debounced search, status/date controls, removable chips, Reset filters and page-size/sort changes preserve query state in URL/back navigation and correctly request server pages.
- [ ] Desktop table and compact mobile cards share result/query/action definitions; cards preserve identity/status/priority/due/actions without whole-page overflow or client-only filtering of paged data.
- [ ] Distinguish empty dataset/no matches; accessible skeleton/retry/error states, canceled/ignored outdated fetches and logout/account-switch cache isolation prevent stale private display.
- [ ] Run real query/API/header/allowlist/privacy integration and responsive URL-state/browser checks; record actual results and index/query documentation within issue.
- [ ] Teammate reviews bounded implementation; feature PR targets `sprint-3-staging`, followed by reviewed promotion to `dev` then release-reviewed `main`. Run applicable typecheck, lint, build and planned tests; record actual commit/environment/results and disclose failures/skips. This planning issue asserts no implementation or passing tests.

## Required branch
`feature/12-request-search-filter-pagination`

## Traceability
- Features: `R12`, `R13`, `R14`
- Functional requirements: `FR-037`, `FR-038`, `FR-039`
- Business rules: `BR-068`, `BR-069`, `BR-072`, `BR-073`
- Acceptance criteria: `AC-037`, `AC-038`, `AC-039`
- Planned tests: `FT-037`, `FT-038`, `FT-039`; `EP-032`, `EP-043`, `UT-12`, `API-04`, `API-05`, `API-06`, `SEC-02`, `SEC-11`, `UI-16`, `UI-20`, `UI-23`, `E2E-13`, `E2E-15`
- Contracts: `docs/specs/specifications.md` (frozen product v1.0), `docs/specs/api-specs.md` (frozen v1.0.1), `docs/specs/ui-specs.md` (frozen v1.0), `docs/specs/test.md` (planned verification).
- Supporting design/traceability: `docs/specs/srs.md`, `docs/specs/system-sds.md`, `docs/specs/traceability.md`, `docs/sprints/sprint-3.md`, root `AGENTS.md`.
- API paths use `/api/v1` unless explicitly stated otherwise; suffixes within a named endpoint family share its prefix. Preserve frozen contracts over older non-frozen sprint suggestions or scaffold defaults; no additional product behavior is implied.

## Estimated effort
- 4 points (planning estimate, not hours)
- Includes business rules, backend/API, frontend/UI, shared schemas, migrations/data integration, negative/race testing, documentation and integration review. Planned review workload mirrors the other teammate’s owned effort.


The required branch got created from sprint-1-staging idk how. So, I created this v2 instead. And if you got any question please feel free to ask me kindly.

Advance Search and Filter please see these

## maintenance-tracking-system
- My own code, can be copy
- https://github.com/oangsa/maintenance-tracking-system
- https://github.com/oangsa/maintenance-tracking-system-api

[Reference-only section omitted at the requesting owner's explicit direction.]
reflection/output: Wrote feature SDS/API/UI/data contracts, numbered acceptance criteria, STS and DoD before implementation. Extended existing resource-scoped queries and shared collections on the v2 branch; retained Domain/Application authorization, direct arrays and exposed X-Pagination. Added compatible date equality/suffix operators, precise UTC queue comparison, statement-consistent request counts, intentional generated indexes, review URL validation/date/chip/page-size/sort controls, and regression coverage. Verification results are recorded in docs/features/request-search-filter-pagination/verification.md. No commit, push, issue comment, pull request, merge or deployment was authorized or performed.

## Issue #12 assistance

@oangsa
prompt: [Owner exclusion instruction omitted verbatim because it names material the owner explicitly requested be excluded from this record.]
reflection/output: Honored the owner's exclusion of the reference-only source name and code from this assistance record. Existing content was preserved.

## Issue #12 assistance

@oangsa
prompt: [Continuation of the implementation request recorded above.]
reflection/output: Final verification passed 559 ordinary tests, all 198 PostgreSQL tests with optional built-listener checks enabled and zero skips, four focused Chromium browser tests, typecheck, lint and build. Corrected a measured mobile chip overflow and preserved existing records. Prepared issue-comment.md and attempted to record the requested evidence on issue #12; automatic approval review rejected the connector's PR-oriented destination parameter as ambiguous. No comment was posted and no alternate write path was attempted. Source remains uncommitted on the v2 branch; teammate review and staged promotion remain pending.

## Issue #12 assistance

@oangsa
prompt: commit  push and open pr to sprint-3-staging
reflection/output: Inspected the complete diff and preserved prior assistance records and exclusions. Fetched origin and confirmed the feature starting commit matches sprint-3-staging. Split specifications, backend/contracts with tests, generated database indexes, UI with tests, and verification/assistance documentation into scoped atomic commits. Recorded the tested source commits and prepared the authorized v2 branch push and feature PR to sprint-3-staging with independent teammate review requested from @kittipichcha. Retained the actual 559 ordinary/198 PostgreSQL/four focused browser results and typecheck/lint/build evidence from the implementation session; source behavior was unchanged during publication preparation. No merge or deployment is authorized.

## Issue #12 assistance

@oangsa
prompt: fix failed ci
reflection/output: Inspected PR #94 Verification run 45937634578 and identified its sole failed browser test: the legacy /^Due/ label selector matched the overdue select and both new date inputs. Reproduced the unchanged focused failure, traced the strict-mode and pending-response teardown paths, and narrowed only the test selector to the combobox role without weakening assertions or changing application behavior/timeouts. Typecheck and lint passed. A full local run exposed accumulated fixture pagination failures (44 passed/nine failed); preserved that database and reran against a separate freshly migrated/seeded disposable PostgreSQL database, where all 53 browser tests passed. Recorded evidence and prepared the scoped test repair for the already-authorized feature branch push and PR CI rerun. No merge or deployment.

## Issue #12 assistance

@oangsa
prompt: commit and push
reflection/output: Confirmed the CI repair was already committed and pushed as df4d836 on feature/12-request-search-filter-pagination-v2, with a clean working tree and no divergence from its tracking branch. Added this required assistance record for the repeat commit/push request; no source behavior changed. The complete GitHub Verification run 45939473365 for df4d836 passed. PR #94 continues to target sprint-3-staging; no merge or deployment.

## Issue #13 assistance

@kittipichcha
prompt: You are an orchestrator agent. Continue implementing GitHub Issue #13 (Comments & Private Attachments — O01 & O02) from Phase 1 through Phase 8 in this worktree, spawning and managing subagents cleanly. (Full packet plan P1 -> P2/P3 -> P4 -> P5 -> P6 -> P7 -> P8 with GCS ADC storage, migration 0017, deploy wiring and test updates; stop before push/PR.)
reflection/output: Orchestrated scoped subagents for contracts, migration 0017 with the protect_submitted_attachment trigger and grants, RequestAccessPolicy and GCS/in-memory storage, comment/attachment services, routes, cleanup worker and deploy wiring, the Discussion / Files UI and wizard Step 4, and PostgreSQL/E2E suites; committed each packet as scoped atomic commits. Full verification passed (typecheck, lint, build, contracts 64, API 268, web 297/299 with the two pre-existing timeouts, PostgreSQL 235, E2E 54, release 14). Verification caught and fixed a CMT-PG-05 test input and a B03 owner-read regression in RequestAccessPolicy. Live GCS tests are blocked (no ADC/test bucket) and the independent review subagent hit quota, both disclosed in verification.md.

## Issue #13 assistance

@kittipichcha
prompt: Please continue until you can create a pr
reflection/output: Completed the Phase 8 documentation updates (STS statuses, verification, test.md, traceability.md, README.md), ran targeted self-review checks in place of the quota-blocked review subagent, and prepared the feature branch push and PR into sprint-3-staging per the explicit instruction. No merge or deployment.

## Issue #13 assistance

@kittipichcha
prompt: You continue until we can finish this issue
reflection/output: Fixed PR #97 blocking finding B01 by enforcing a bounded request-body reader (apps/api/src/Presentations/Guards/boundedBody.ts) in AttachmentRoutes.ts before multipart parsing and adding concurrent streamed and Content-Length regression tests (ATT-API-05b, ATT-API-05c). Resolved B02 by executing npm run test:storage against the isolated test bucket approval-system-attachments-test in cpe334-514311 via ADC (9/9 passed: production-bucket guard + GCS-IT-01..08). Addressed N01 by locking and checking the reservation status (UPLOADING) inside AttachmentRepository.FinalizeUpload so expired reservations reclaimed by cleanup cannot finalize dangling metadata (verified with ATT-REC-11; 11/11 in attachmentCleanup.test.ts passed). Wired optional CLEANUP_JOB_NAME deployment updates into deploy/release.sh, .github/workflows/deploy.yml, and deploy/tests/release.test.ts (14/14 passed), and documented Cloud Run Job + Cloud Scheduler provisioning and recovery in docs/features/comments-private-attachments/cleanup-runbook.md. Verified typecheck, lint, test:contracts (64/64), and test:api (270/270). Remaining external gates: GCP Cloud Run Job/Scheduler provisioning (B03) and teammate review + GitHub CI Verification (B04).

## Issue #13 assistance

@kittipichcha
prompt: Fix this issue according to this plan (PR #97 — Step-by-step remediation plan for Issue #13, P0–P6)
reflection/output: Verified baseline commit 397c141ceb4422b0cb2894e3a5c71a0425f1239d on feature/13-sprint-3-full-stack-comments-private-attachments. Reproduced the 22/54 E2E failure on a reused database after integration tests and confirmed 54/54 pass on a freshly recreated database, then added disposable database recreation, migration, and seeding before Playwright in .github/workflows/ci.yml (B07). Implemented 10-minute periodic rechecking of ABANDONED tombstones in AttachmentCleanupRepository.ReconcileAbandonedTombstones and MarkJobSucceeded plus FINALIZED/ABANDONED/missing-reservation guards in AttachmentRepository.FinalizeUpload and AbandonReservationAndEnqueueCleanup (B05), verified by ATT-REC-12..19 (19/19 in attachmentCleanup.test.ts). Updated cleanup-runbook.md for terminal-failure Cloud Logging monitoring (failedJobs > 0), targeted failed-job recovery, execution overlap vs task parallelism, and operator-enforced CLEANUP_JOB_NAME release gating (B03-R1, N06, N07). Removed filename-only fallback, ambiguous multi-match auto-confirmation, and concurrent identical-file ID collision in WorkingAttachmentsUploader.tsx (N02), verified by ATT-UI-15..20 (16/16 in requestWizardAttachments.test.tsx). Synchronized sds.md, acceptance-criteria.md, sts.md, ADR-13 (GCS_BUCKET_NAME), test.md, traceability.md, README.md, and verification.md, and resolved findings from an independent review-pr subagent. Verified typecheck, lint, build, test:contracts (64/64), test:api (270/270), test:web (302/304 with the two pre-existing adminRequestTypes.test.tsx timeouts; requestWizardAttachments.test.tsx 16/16 after final edit), test:release (14/14), test:initialization (1/1), test:integration (21 files, 243 passed, 2 skipped prior to adding ATT-REC-19; targeted attachment suites 36/36 after final edit), test:storage (9/9), and test:e2e (54/54 on clean DB). No commit, push, merge, or production deployment was performed.

## Issue #13 assistance

@kittipichcha
prompt: commit and push
reflection/output: Split the verified remediation changes into four scoped atomic commits (CI isolation, late-write attachment recovery, web upload reconciliation, and aligned contracts/runbook/verification docs) and pushed feature/13-sprint-3-full-stack-comments-private-attachments to origin. No merge or production deployment was performed.

## Issue #13 assistance

@kittipichcha
prompt: Could you follow this plan PR #97 — Review and implementation plan ...
reflection/output: Implemented PR #97 remediation items B01 (Phase A), B02, B03, B04, B05, and N02. Removed the unsafe delegationValid boolean shortcut from RequestAccessPolicy.ts, unified RequestService.Readable/Revision with RequestAccessPolicy, and added ACC-UT-03..05 in requestAccessPolicy.test.ts (5/5 passed). Updated DiscussionFilesPanel.tsx to retrieve working-revision attachments independently, paginate submitted revisions via readRevisions with authoritative revisionNumber labels, and hide comment compose controls from read-only owners lacking the REQUESTER role; added ATT-UI-21..28 and CMT-UI-06..08 in discussionFiles.test.tsx (19/19 passed) and extended E2E-12 in e2e/comments-private-attachments.spec.ts (1/1 passed on freshly recreated workflow_test DB). Isolated gcsStorage.test.ts fixtures with unique keys and guaranteed cleanup (N02), and added attachmentWorkflow.test.ts covering GCS-IT-07 and GCS-IT-09..13 (B04). Updated acceptance-criteria.md, sts.md, and verification.md. Verified typecheck, lint, build, test:contracts (64/64), test:api (273/273), test:integration (21 files, 244 passed, 2 skipped), test:initialization (1/1), test:release (14/14), test:storage (1 passed, 14 skipped without GCS_TEST_BUCKET), and E2E-12 (1/1). Remaining gates: live GCS execution of GCS-IT-01..13 with ADC and GCS_TEST_BUCKET, Issue #14 persistent delegation integration (B01 Phase B / D01), PR #97 description sync (N01), and teammate re-review. No git commit or push was performed.

## Issue #13 assistance

@kittipichcha
prompt: allow commit and push, and give me the full command of gcp for me
reflection/output: Organized the verified PR #97 remediation changes into four scoped atomic commits (actor-bound delegation policy hardening, revision-scoped attachment UI and read-only comment control gating, live GCS workflow and isolation tests, and synchronized AC/STS/verification/ai_use documentation), pushed feature/13-sprint-3-full-stack-comments-private-attachments to origin, and provided the PowerShell command sequence for running live GCS verification with GCP ADC.

## Issue #13 assistance

@kittipichcha
prompt: npm run test:storage (15/15 passed)
reflection/output: Recorded the live GCS test execution results at commit 4f1323f (2 files, 15/15 passed, 0 skipped across gcsStorage.test.ts and attachmentWorkflow.test.ts against approval-system-attachments-test in cpe334-514311) in sts.md and verification.md, and committed/pushed the documentation update.

## Issue #13 assistance

@kittipichcha
prompt: PR #97 — Merge readiness review (Changes Requested, HEAD 1415789; blocking findings B01–B05, non-blocking N01–N02, D01 coordination, Plan to fix Phases 1–3)
reflection/output: Remediated PR #97 blocking findings B02–B05 and non-blocking N01 on feature/13-sprint-3-full-stack-comments-private-attachments (working tree on top of 1415789ba2cd15e1e3ffd38d57b3b8ede92df752) without altering Issue #14 delegation ownership (B01/D01). Unified read-only owner working-attachment visibility across RequestAccessPolicy.CanReadWorkingAttachments, AttachmentService.ListAttachments, and DiscussionFilesPanel.tsx while keeping upload/delete forbidden (403) and removing unused instance forwarding methods on RequestAccessPolicy (N01); added ATT-API-RO-01..03, ATT-PG-RO-01, and ATT-UI-RO-01. Exposed unresolved attachment operation state from WorkingAttachmentsUploader.tsx to RequestWizard.tsx, blocked navigation and submission while draft prep/upload/finalization/deletion/UNKNOWN verification are unresolved, refreshed working attachments on Step 5 with form-value preservation and error/retry separation, and kept zero-match UNKNOWN uploads in UNKNOWN with Verify status rather than advertising safe retry; updated ATT-UI-06/12/15/17/20 and added ATT-UI-LC-01..09 and E2E-12b. Strengthened live GCS recovery tests GCS-IT-10 (post-write interruption), GCS-IT-10b (pre-write failure), and GCS-IT-11 (automatic scheduled tombstone reconciliation around nextAttemptAt without manual job updates). Synchronized acceptance-criteria.md, sds.md, sts.md, verification.md, docs/specs/test.md, and docs/specs/traceability.md. Verified typecheck, lint, build, test:contracts (64/64), test:api (274/274), test:initialization (1/1 on fresh DB), test:integration (21 files, 245 passed, 2 pre-existing skips), test:storage (2 files, 16/16 against approval-system-attachments-test), test:release (14/14), targeted web component suites (78/78; full test:web 321/323 with pre-existing adminRequestTypes.test.tsx timeouts), and Playwright e2e/comments-private-attachments.spec.ts (2/2). No commit, push, merge, or deployment was performed.

## Issue #13 assistance

@kittipichcha
prompt: Okay I approve, For B01 you don' t need to implement it and I wonder why it is block in the first placw
reflection/output: Explained why B01 was flagged (RequestAccessPolicy and CMT-AC-01/ATT-AC-03 require actor-bound delegation context while CommentRepository.ReadRequestAccessContextFromTransaction and ToRequestAccessContext do not populate delegation rows yet because persistent delegation schema belongs to Issue #14). Per explicit owner approval, split the verified B02–B05 and N01 remediation into four scoped atomic commits and pushed feature/13-sprint-3-full-stack-comments-private-attachments to origin, keeping B01/D01 deferred to Issue #14. No merge or deployment.

## Issue #13 assistance

@kittipichcha
prompt: fix the ci
reflection/output: Inspected GitHub Actions Verification run 46229196429 (PR #97, HEAD 807363f), where all build/unit/integration steps and 54/55 Playwright browser tests passed and only e2e/request-list-detail.spec.ts:176 failed expecting "No submitted files attached." instead of the authoritative revision-scoped empty state "No files attached to Revision 1." introduced in commit c89558f (ATT-UI-23). Reproduced the exact failure locally on a freshly recreated, migrated, and seeded workflow_test database, updated e2e/request-list-detail.spec.ts:176 to expect "No files attached to Revision 1." without changing application behavior, and verified e2e/request-list-detail.spec.ts (1/1), typecheck, and lint. No commit or push performed.

## Issue #13 assistance

@kittipichcha
prompt: yeah commit and push it 
reflection/output: Committed the verified e2e/request-list-detail.spec.ts assertion fix and ai_use.md assistance records as scoped atomic commits and pushed feature/13-sprint-3-full-stack-comments-private-attachments to origin to re-trigger PR #97 Verification CI. No merge or deployment.

## Issue #13 assistance

@kittipichcha
prompt: Fllow this plan PR #97 — Merge Readiness Review (B06 strict multipart validation, B07 delegation traceability, N01-N03 documentation sync, Task 5 migration verification, Task 6 verification) and spawn sub agent to implement it
reflection/output: Delegated B06 and B07/N02/N03 to two parallel `implement` subagents on disjoint scopes and verified the results locally on `feature/13-sprint-3-full-stack-comments-private-attachments` (base `b4a6e13`). Enforced strict multipart field allowlist (`file`, `workingRevisionId`) and cardinality (`file === 1`, `workingRevisionId <= 1`) in `apps/api/src/Presentations/Routes/AttachmentRoutes.ts` before invoking `AttachmentService.UploadAttachment()` and added `ATT-API-07a..07e` in `apps/api/tests/integration/attachments.test.ts` asserting `422 VALIDATION_ERROR` with zero DB/reservation/storage/cleanup side effects on invalid inputs and `201` on valid inputs. Updated `docs/features/comments-private-attachments/sts.md` (added `ATT-API-07a..07e`, aligned `CMT-API-05` malformed UUID `404 NOT_FOUND`, removed inaccurate delegation claim from `CMT-PG-01`, and added `DEL-PG-01` as `Blocked (Issue #14)`), `docs/features/comments-private-attachments/acceptance-criteria.md`, `docs/specs/api-specs.md` (§10 adjustable attachment media-type defaults referencing `sds.md`/`ADR-13`), `docs/specs/traceability.md`, `docs/specs/test.md`, and `docs/features/comments-private-attachments/verification.md`. Confirmed migrations `0000`–`0017` remain unchanged. Verified locally: `npm run typecheck` (pass), `npm run lint` (pass), `npm run test:contracts` (11 files, 64/64 pass), `npm run test:api` (32 files, 279/279 pass including `attachments.test.ts` 23/23), and `npm run build` (pass). Left Task 3 (`B01`/`D01` persisted delegation integration) deferred to Issue #14 pending explicit reviewer approval; no git commit, push, PR description edit, or merge was performed.

## Issue #13 assistance

@kittipichcha
prompt: approve to commit and push 
reflection/output: Organized the verified PR #97 B06, B07, and N01-N03 remediation into three scoped atomic commits (`fix(attachments): enforce multipart field cardinality`, `docs(collaboration): distinguish delegation integration coverage`, and `docs(attachments): synchronize contracts and verification evidence`) and pushed `feature/13-sprint-3-full-stack-comments-private-attachments` to `origin`. No merge or deployment performed.


## Issue #13 assistance

@kittipichcha
prompt: Could you fix according to this PR #97 — Merge Readiness Review (Reviewed commit: 7815e90; B01 persisted delegation deferral, B08 ambiguous upload classification, D02 conservative reconciliation identity, N01-N03 PR/filename/issue sync, ATT-UI-LC-10..14). You are an orchestrator agent so please spawn implement agent and review it at the end
reflection/output: Orchestrated PR #97 B08, D02, and N02 remediation on `feature/13-sprint-3-full-stack-comments-private-attachments` by delegating implementation to an `implement` subagent (`flash`) and running an independent read-only `review-pr` subagent (`pro`) pass (verdict: PASS, 0 blocking findings). Updated `apps/web/app/api/requests.ts` (`uploadAttachment` classifies malformed `2xx` and `5xx`/`408` responses as `ambiguousCommit: true` while keeping definite `4xx` rejections retryable), `apps/web/app/modules/requests/WorkingAttachmentsUploader.tsx` (conservative `UNKNOWN` reconciliation that always refreshes the authoritative server list, never auto-confirms solely by filename+size, retains `Verify status`/`Dismiss` without `Retry`, and normalizes filenames matching backend `SanitizeAttachmentFileName`), `apps/web/tests/components/requestWizardAttachments.test.tsx` (updated `ATT-UI-06`, `ATT-UI-15`, `ATT-UI-LC-03`/`04` and added `ATT-UI-LC-10..14`), and synchronized `docs/features/comments-private-attachments/{sds.md,acceptance-criteria.md,sts.md,verification.md}` and `docs/specs/{test.md,traceability.md}` while keeping `B01`/`D01`/`DEL-PG-01` explicitly deferred to Issue #14 pending reviewer approval. Verified locally: `npm run typecheck` (pass), `npm run lint` (pass), `npm run build` (pass), `npm run test:contracts` (64/64), `npm run test:api` (279/279), targeted web suites `requestWizardAttachments.test.tsx` + `discussionFiles.test.tsx` (49/49), and full `npm run test:web -- --maxWorkers=2 --testTimeout=15000` (328/328; default 5000ms timed out in unrelated `adminRequestTypes.test.tsx`). No git commit, push, PR/issue edit, or merge was performed.

## Issue #17 assistance

@kittipichcha
prompt: Could you continue from this Ran check git status and commits\
Analyzed ReportPdfRenderer.ts:L1-303\
Analyzed reportPdfRenderer.test.ts:L1-194\
Analyzed I18N_INVENTORY.md:L1-80\
Analyzed package.json:L1-38\
Analyzed index.ts:L1-81\
Analyzed createApplication.ts:L1-157\
Analyzed reporting.test.ts:L1-52\
Analyzed root.tsx:L1-75\
Analyzed preferencesContext.tsx:L1-152\
Analyzed adminRequestTypes.test.tsx:L1-180\
Ran check font assets and Dockerfiles\
Analyzed Dockerfile:L1-20\
Analyzed cors.ts:L1-58\
Analyzed Dockerfile:L1-24\
Ran check Docker daemon status · Exited with code 1\
Analyzed package.json:L1-59\
Analyzing reporting.test.ts\
Ran list existing test files\
Analyzed preferences.ts:L1-197\
Analyzed index.ts:L1-65\
Analyzed errors.ts:L1-159\
Analyzed formatters.ts:L1-56\
Analyzed data-contract.md:L1-66\
Analyzed ui-contract.md:L1-74\
Analyzed ui-specs.md:L80-160\
Analyzed app.css:L1-127\
Used tool: invoke_subagent\
Used tool: invoke_subagent\
Used tool: invoke_subagent\
\
I have inspected the existing branch state (\`7f8633a\` on \`feature/17-sprint-3-full-stack-pdf-reports-responsive-ui-dark-mode-i18n\`), diagnosed the earlier test failures, and launched \*\*Wave 1\*\* with three parallel subagents across strictly isolated file boundaries:\
\
1\. \*\*[T2 Backend PDF Engineer]\(conversation://b200a43b-9c58-4419-ac0a-3acc24a47676)\*\* (\`apps/api\`, \`packages/contracts/tests/reporting.test.ts\`): Fixing the PDFKit footer margin pagination overflow and Noto Sans Thai \`SARA AM\` glyph normalization in the PDF text extractor, adding \`CT-01\`, \`EP-075\`, \`API-07\`, \`API-10\`, and creating \`apps/api/tests/postgres/reportingPdf.test.ts\` (\`FT-050\`, \`SEC-10\`).\
2\. \*\*[T3 Frontend PDF Engineer]\(conversation://c2c25eba-51ea-4fa8-8014-1a0bb27bad98)\*\* (\`apps/web/app/api/\*\`, \`lib/download.ts\`, \`ReportsPage.tsx\`): Building shared authenticated binary response transport, refactoring attachment downloads onto it, adding \`Download current page as PDF\` with filter/session-generation safety, and writing \`BIN-01..09\` and \`UI-19\` tests.\
3\. \*\*[T4/T5 Preferences and i18n Engineer]\(conversation://087ae38d-5d0e-465f-9e1f-8dc26dfeb6cb)\*\* (\`apps/web/app/modules/preferences/\*\`, \`lib/i18n/\*\`, \`app.css\`, \`root.tsx\`, public/shell views): Hardening Gregorian Bangkok/calendar date formatting, SSR-safe theme/language cookies, public-route preference controls, and \`PREF-01\`, \`FT-051\`, \`FT-052\`, \`UI-04\`, and \`I18N-01..05\` tests.\
\
\*(Note: Docker Desktop is currently stopped on this host, so unit/API/contract/component/build checks will be executed live while PostgreSQL/Docker-dependent suites will be typechecked and accurately recorded as \`Not Run\` unless Docker is started.)\*\
\
Waiting for the Wave 1 subagents to finish.\
\
Ran stage T2 backend PDF files\
Ran commit C02 backend PDF export\
Found 5 subagents\
Ran push C02 commit to remote
reflection/output: Recovered HEAD 6ba0c1e and preserved the unfinished frontend changes. Verified the binary PDF/attachment transport, integrated preferences and localization, and continued the remaining Issue #17 implementation. Actual check results and unresolved gates are recorded in docs/features/pdf-report-design-localization/verification.md; no new commit or push was performed.


## Issue #17 assistance

@kittipichcha
prompt: This one is the original plan&#x20;

Yes. The entire implementation plan for Issue #15 is based on the `sprint-3-staging`**&#x20;branch**, not `main` or `dev`.

|   |
| - |

Property

|   |
| - |

Reference

|   |
| - |

Base branch

|   |
| - |

[`sprint-3-staging`](https://github.com/oangsa/approval-system/tree/sprint-3-staging?utm_source=chatgpt.com)

|   |
| - |

Reviewed commit

|   |
| - |

[`44d7c39`](https://github.com/oangsa/approval-system/commit/44d7c39f30554ad9f6dd0fac9e9d98e1df229ff4?utm_source=chatgpt.com)

|   |
| - |

Latest merged PR at review

|   |
| - |

\#97 — Comments & Private Attachments

|   |
| - |

Development branch

|   |
| - |

`feature/15-notifications-sla-escalation`

|   |
| - |

PR target

|   |
| - |

`sprint-3-staging`

I also separately inspected **PR #98 (Issue #14)** at commit `52f6c5f` to anticipate conflicts involving shared components, database migrations, reassignment, delegation and admin escalation search.



However, I did **not** treat PR #98 as already merged.



The plan therefore distinguishes between:

- **Existing implementation:** Code already present in `sprint-3-staging`.
- **Incoming implementation:** Code currently in PR #98 that Issue #15 should reuse after integration.
- **New implementation:** Code that Issue #15 is responsible for delivering.

Before implementation begins, the coding agent should fetch the latest `sprint-3-staging` HEAD and reconcile any changes since the reviewed commit, particularly if PR #98 has subsequently merged.



I approve all recommendation & you are orchestrator agent, don't need to review yet I will hand it to my another agent 
reflection/output: Identified the Issue #15 versus Issue #17 scope mismatch and paused new implementation until clarified. Honored the orchestration instruction and did not run an independent review. The user confirmed continuing Issue #17, so no Issue #15 features were implemented.


## Issue #17 assistance

@kittipichcha
prompt: Continue Issue #17; use the orchestration and no-review instructions
reflection/output: Continued Issue #17 with bounded implementation agents and retained independent review as the user's separate handoff. Implemented and verified existing delivered screens only; Issues #14–#16 business capabilities remain outside scope.


## Issue #17 assistance

@kittipichcha
prompt: This is the plan
reflection/output: Read the supplied Issue #17 implementation plan in the attached ข้อความที่วาง.txt and reconciled it with frozen repository contracts. Continued current-page PDF export, PDFKit with Thai fonts, SSR-readable preference cookies, typed dictionaries, delivered-screen localization, semantic statuses, desktop collapse, responsive and keyboard verification. No independent reviewer approval, merge or deployment was claimed.


## Issue #17 assistance

@kittipichcha
prompt: continue
reflection/output: Resumed verification after implementation agents reached a service usage limit. Collected 349 passing API/contract tests and 256 passing real-PostgreSQL tests, restored accidentally replaced decision-dialog tests, completed remaining upload/localization work, and continued full regression and packaging checks. Final observed results and limitations are recorded in the feature verification ledger.


## Issue #17 assistance

@kittipichcha
prompt: Could you read the current progress of issue17 and then continue with this plan then commit feature by feature and push what you have done, if there's any remaining work that you can't achieve please inform me and push the rest 
reflection/output: Read the current issue, feature contracts, supplied plan and existing working tree. Coordinated bounded planning and implementation agents, preserved prior work, repaired the system-theme startup flash and localized browser assertions, and continued actual regression verification. The user authorized feature-scoped commits and pushing the existing feature branch. Actual test outcomes and remaining teammate-review and integration gates are recorded in docs/features/pdf-report-design-localization/verification.md.


## Issue #17 assistance

@kittipichcha
prompt: # **Implementation plan — Issue #17**

[GitHub Issue #17 — PDF Reports, Responsive UI, Dark Mode & i18n](https://github.com/oangsa/approval-system/issues/17?utm_source=chatgpt.com)

Planning status

Needs final confirmation

Sprint

**Sprint 3**

Estimated effort

**6 story points**

Primary owner

@kittipichcha

Independent reviewer

@oangsa

Features

4

Implementation started

No

Implementation branch

`feature/17-pdf-report-design-localization`

Target branch

`sprint-3-staging`

## **1. Executive Summary**

Issue #17 is not simply a PDF export or frontend styling issue. It is the final cross-cutting user-experience integration slice covering four features.

| Feature | Description              | Implementation impact                               |
| ------- | ------------------------ | --------------------------------------------------- |
| O21     | PDF Report Export        | Backend, API, frontend, security                    |
| O24     | Dark Mode                | Shared frontend foundation and SSR                  |
| O25     | Thai / English UI        | Localization, error handling, configurable metadata |
| R17     | Responsive & Polished UX | Shared components and all delivered screens         |

The existing repository already contains several foundations that should be reused:

- Authorized reporting service and PostgreSQL aggregation queries.
- Report search contracts and reusable URL-based filter state.
- Binary attachment download implementation.
- Light and dark Tailwind CSS variables.
- Desktop sidebar, sticky header and mobile navigation drawer.
- Reusable desktop table and mobile card collections.
- Localized request-type and field schemas with English fallback.
- Session-generation tracking to prevent stale private data exposure.

**The implementation should extend these foundations, not create a second reporting engine, UI component system, authentication mechanism or localization contract.**

My recommended implementation order is:

1. Version feature SDS, contracts, acceptance criteria and STS.
2. Implement authorized PDF generation and binary API.
3. Implement PDF download and error handling.
4. Implement persistent SSR-compatible theme preferences.
5. Implement centralized Thai/English localization.
6. Complete responsive, accessibility and semantic-status hardening.
7. Integrate remaining Sprint 3 features and execute regression tests.
8. Perform independent review and prepare release evidence.

## **2. Research Summary**

### **Repository baseline**

| Item                    | Verified state                                                                                  |
| ----------------------- | ----------------------------------------------------------------------------------------------- |
| Repository              | `oangsa/approval-system`                                                                        |
| Planning base           | `sprint-3-staging`                                                                              |
| Baseline HEAD           | `44d7c39f30554ad9f6dd0fac9e9d98e1df229ff4`                                                      |
| Issue #17               | Open                                                                                            |
| Issue comments          | None                                                                                            |
| Required feature branch | Not present in retrieved branch inventory                                                       |
| Relationship to `dev`   | Sprint 3 staging is 43 commits ahead; dev has no additional divergent commits in the comparison |
| Local working tree      | Not available for inspection                                                                    |
| Runtime verification    | Not performed during planning                                                                   |

[View pinned repository baseline](https://github.com/oangsa/approval-system/tree/44d7c39f30554ad9f6dd0fac9e9d98e1df229ff4?utm_source=chatgpt.com)

### **Documents consulted**

| Document                                                                                                                                                                      | Purpose                                                            |
| ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------ |
| [AGENTS.md](https://github.com/oangsa/approval-system/blob/44d7c39f30554ad9f6dd0fac9e9d98e1df229ff4/AGENTS.md?utm_source=chatgpt.com)                                         | Architecture, coding standards, Git workflow                       |
| [specifications.md](https://github.com/oangsa/approval-system/blob/44d7c39f30554ad9f6dd0fac9e9d98e1df229ff4/docs/specs/specifications.md?utm_source=chatgpt.com)              | Frozen functional and business requirements                        |
| [api-specs.md](https://github.com/oangsa/approval-system/blob/44d7c39f30554ad9f6dd0fac9e9d98e1df229ff4/docs/specs/api-specs.md?utm_source=chatgpt.com)                        | PDF, authorization, response and error contracts                   |
| [ui-specs.md](https://github.com/oangsa/approval-system/blob/44d7c39f30554ad9f6dd0fac9e9d98e1df229ff4/docs/specs/ui-specs.md?utm_source=chatgpt.com)                          | Frozen responsive, theme and localization behavior                 |
| [styling-contract.md](https://github.com/oangsa/approval-system/blob/44d7c39f30554ad9f6dd0fac9e9d98e1df229ff4/docs/specs/generics/styling-contract.md?utm_source=chatgpt.com) | Tailwind, typography, motion and reusable components               |
| [test.md](https://github.com/oangsa/approval-system/blob/44d7c39f30554ad9f6dd0fac9e9d98e1df229ff4/docs/specs/test.md?utm_source=chatgpt.com)                                  | Master verification requirements                                   |
| `srs.md`, `system-sds.md`                                                                                                                                                     | Requirement and architecture mapping                               |
| `traceability.md`                                                                                                                                                             | Feature-to-requirement-to-test mapping                             |
| `sprint-3.md`                                                                                                                                                                 | Sprint scope and release obligations                               |
| Issue #11 feature contracts                                                                                                                                                   | Existing reporting query and authorization behavior                |
| Issue #11 and #12 verification records                                                                                                                                        | Historical regression evidence and known test-environment problems |

Relevant sections of these documents were retrieved from the pinned branch. I also inspected the reporting backend, transport layer, frontend reporting page, shell, localization helpers, metadata schemas, CSS tokens and repository file inventory.

The supplied `planning-agent`, `review-pr` and `plan-2-fix` instructions govern this plan.&#x20;

planning-agent.md

skill.md

SKILL.md



## **3. Issue and Dependency Gate**

### **Explicit dependencies**

| Dependency                                                                                                                | GitHub state | Repository evidence                                                                                        | Planning impact     |
| ------------------------------------------------------------------------------------------------------------------------- | ------------ | ---------------------------------------------------------------------------------------------------------- | ------------------- |
| [#11 — Reporting, Dashboards & Timeline](https://github.com/oangsa/approval-system/issues/11?utm_source=chatgpt.com)      | Closed       | Reporting service, schemas, repository, UI and tests exist on target branch; feature branch is an ancestor | Available for reuse |
| [#12 — Search, Filters, Sorting & Pagination](https://github.com/oangsa/approval-system/issues/12?utm_source=chatgpt.com) | Closed       | Search implementation and reusable mobile collection components exist; feature branch is an ancestor       | Available for reuse |
| [#1 — Authentication & Role Access](https://github.com/oangsa/approval-system/issues/1?utm_source=chatgpt.com)            | Closed       | Shared authentication, refresh and identity-generation mechanisms exist                                    | Preserve and reuse  |

Historical verification records contain successful test runs for #11 and #12. However, those results do not establish that the current staging HEAD passes every check. Run a fresh baseline verification.

### **Additional integration dependencies**

These are not new formal dependencies for starting #17, but they affect its final acceptance.

| Issue                                                                                                                        | Current state           | Integration required                                                        |
| ---------------------------------------------------------------------------------------------------------------------------- | ----------------------- | --------------------------------------------------------------------------- |
| #13 — Comments and Private Attachments                                                                                       | Code present in staging | Localized attachment errors and discussion UI; binary download regression   |
| [#14 — Reassignment, Delegation & Bulk Approval](https://github.com/oangsa/approval-system/issues/14?utm_source=chatgpt.com) | Open                    | Delegated report visibility, dialogs, queue actions and localization        |
| [#15 — Notifications, SLA & Escalation](https://github.com/oangsa/approval-system/issues/15?utm_source=chatgpt.com)          | Open                    | Notification text, bell, deadline presentation and escalation UI            |
| [#16 — User Management, Registration & Recovery](https://github.com/oangsa/approval-system/issues/16?utm_source=chatgpt.com) | Open                    | Public SSR pages, administrator forms, recovery and validation localization |

**Important:** You can implement the independent #17 foundations now. Do not mark its full-product integration criteria passed until the relevant remaining Sprint 3 screens and workflows are available and verified.

## **4. Ground-Truth Requirements**

### **Functional requirements**

| Requirement | Feature | Required behavior                                                                            |
| ----------- | ------- | -------------------------------------------------------------------------------------------- |
| FR-040      | R17     | Responsive, keyboard-accessible UI with complete loading, empty, validation and error states |
| FR-050      | O21     | PDF export uses the same filters and authorized visibility as reports                        |
| FR-051      | O24     | Consistent light and dark theme support                                                      |
| FR-052      | O25     | Thai/English navigation, feedback, labels and configured-field fallback                      |

Source: `docs/specs/specifications.md`, lines 143 and 153–155.

### **Business rules**

| Rule   | Implementation constraint                                                                |
| ------ | ---------------------------------------------------------------------------------------- |
| BR-054 | Administrator privileges must not expose confidential request payloads                   |
| BR-068 | Reports, PDFs, filters and aggregates must enforce backend data scope                    |
| BR-070 | Configured labels must have localized values and English fallback                        |
| BR-071 | Status meaning and critical interactions must remain accessible without relying on color |
| BR-072 | Errors must not expose secrets, SQL, stack traces or foreign-resource existence          |
| BR-073 | Define meaningful busy, empty, validation, forbidden, conflict and recoverable errors    |

Source: `specifications.md`, lines 227 and 247–252.

### **Non-functional requirements**

| Requirement | Application to #17                                     |
| ----------- | ------------------------------------------------------ |
| NFR-005     | Validate report inputs and preserve safe errors        |
| NFR-007     | Reuse existing modules and shared contracts            |
| NFR-008     | Accessibility and keyboard usability                   |
| NFR-009     | Localization                                           |
| NFR-010     | Traceable implementation and actual execution evidence |

## **5. Locked Decisions**

These are established by the issue and frozen repository specifications.

| Decision                               | Authority         | Agent may change? |
| -------------------------------------- | ----------------- | ----------------- |
| Node.js 24 and npm Workspaces          | D-01, AGENTS.md   | No                |
| Elysia through `@elysia/node`          | D-01              | No                |
| PostgreSQL and Drizzle                 | D-01              | No                |
| React Router 7 with public SSR         | AGENTS.md         | No                |
| Tailwind and shadcn/ui                 | UI specification  | No                |
| Lucide icon library                    | UI §2.5           | No                |
| Shared Zod contracts                   | AGENTS.md         | No                |
| System/Light/Dark theme                | UI-01             | No                |
| Persistent Thai/English selection      | UI-09             | No                |
| English fallback for configured labels | BR-070            | No                |
| Bangkok timezone for instants          | UI §2.4           | No                |
| Mobile cards below 768px               | UI-07             | No                |
| PDF shares report authorization        | API §6.8          | No                |
| Direct PDF binary response             | API specification | No                |
| Tailwind motion by default             | UI-11             | No                |
| Independent teammate review            | Issue #17         | No                |

Do not change the API enum keys, approval state machine, authentication model, or existing user permissions.

## **6. Requirement Matrix**

I normalized the issue's 12 acceptance criteria into `I17-AC01` through `I17-AC12`. These are proposed child IDs for the feature specification; they do not replace the existing canonical AC IDs.

| Issue AC | Canonical AC | Required behavior                             | Current state           | Task  | Primary tests              |
| -------- | ------------ | --------------------------------------------- | ----------------------- | ----- | -------------------------- |
| I17-AC01 | AC-050       | Authorized PDF binary endpoint                | Missing                 | T2    | EP-075, API-07, API-10     |
| I17-AC02 | AC-050       | PDF/report filter and permission parity       | Query foundation exists | T2    | FT-050, SEC-10             |
| I17-AC03 | AC-050       | Download states and filter retention          | Missing                 | T3    | UI-19, E2E-12              |
| I17-AC04 | AC-051       | Persistent System/Light/Dark                  | CSS tokens only         | T4    | FT-051, UI-03              |
| I17-AC05 | AC-052       | Initial locale, manual override, translations | Partial                 | T5    | FT-052, UI-04              |
| I17-AC06 | AC-052       | Metadata fallback, long strings, dates        | Partial                 | T5    | UI-24, OPS-05              |
| I17-AC07 | AC-040/051   | Semantic status colors and labels             | Partial                 | T6    | UI-02, UI-24               |
| I17-AC08 | AC-040       | Responsive shell/cards/forms                  | Partial                 | T6    | UI-16, UI-23               |
| I17-AC09 | AC-040       | Keyboard, focus, dialogs, reduced motion      | Partial                 | T6    | UI-21, OPS-06              |
| I17-AC10 | AC-040       | Safe errors and account isolation             | Partial                 | T5–T7 | UI-20, SEC-14              |
| I17-AC11 | All four     | Full integrated regression                    | Not verified            | T7    | E2E-12–15, OPS-05/06       |
| I17-AC12 | All four     | Reviewed delivery and actual evidence         | Not started             | T8    | CI, build, review evidence |

Every row remains **Planned or Not Run** for Issue #17.

## **7. Scope**

| Classification   | Scope                                                                       |
| ---------------- | --------------------------------------------------------------------------- |
| In scope         | PDF generation, authorization, binary response and download UX              |
| In scope         | Theme and language preference infrastructure                                |
| In scope         | Localization of delivered screens, errors, statuses and configurable labels |
| In scope         | Responsive design, accessibility and integrated regression                  |
| Verify and reuse | Reporting query, search schemas, authentication, collection components      |
| Verify and reuse | Existing localized metadata and CSS variables                               |
| Out of scope     | CSV/Excel export and additional chart analytics                             |
| Out of scope     | New reporting permissions or unrestricted administrator access              |
| Out of scope     | Account-synchronized preferences or a preference-management API             |
| Out of scope     | New database tables without a demonstrated requirement                      |
| Out of scope     | Implementing functionality owned by issues #14–#16                          |
| Out of scope     | Replacing Tailwind, shadcn/ui or the existing architecture                  |

## **8. Contradictions and Decisions**

I identified the following decisions and integration gaps that must be addressed before implementation is considered fully ready.

### **D17-01 — PDF pagination behavior**

The existing reporting endpoint accepts pagination parameters as part of `reportSearchSchema`. However, the frozen PDF requirements do not explicitly distinguish exporting the currently displayed page from exporting every matching aggregate group.

| Option                         | Current page       | All matching groups            |
| ------------------------------ | ------------------ | ------------------------------ |
| Exact on-screen row parity     | Yes                | Across multiple pages          |
| Reuse existing query unchanged | Yes                | Requires extension             |
| Predictable export size        | Maximum 100 groups | Potentially much larger        |
| Additional DB query behavior   | None               | Required                       |
| Implementation complexity      | Low                | Medium                         |
| Recommended                    | **Yes**            | No, unless explicitly required |

**Proposed decision:** Export the current filtered and sorted report page, using the exact same normalized query as the displayed report. Label the control **Download current page as PDF** so users are not misled.

If you intend PDF export to include every matching report group, this decision must change before implementation.

### **D17-02 — Theme and language persistence**

Use browser-local, non-sensitive preferences with SSR-compatible cookies rather than database-backed preferences.

This avoids introducing user preference tables and allows the server to render the appropriate initial language without reading browser APIs during SSR.

| Preference | Allowed values            | Default                                    |
| ---------- | ------------------------- | ------------------------------------------ |
| Theme      | `system`, `light`, `dark` | `system`                                   |
| Language   | `en`, `th`                | First supported preference, otherwise `en` |

No tokens, user IDs, permissions or private content may be stored in these preference cookies.

### **D17-03 — PDF generation library**

The current API workspace has no PDF generation dependency.

I recommend using **PDFKit** because it supports Node streams, embedded fonts and multi-page document generation without requiring a browser instance on the backend.&#x20;

[image](https://www.google.com/s2/favicons?domain=https://pdfkit.org\&sz=32)

pdfkit.org+1



| Library                 | Decision                                                         |
| ----------------------- | ---------------------------------------------------------------- |
| PDFKit                  | Recommended backend PDF generator                                |
| PDF.js                  | Development-only PDF content verification                        |
| Puppeteer               | Not selected; unnecessary browser infrastructure                 |
| Frontend PDF generation | Not selected; less suitable for authoritative server-side export |
| Custom PDF encoder      | Not selected; unnecessary maintenance burden                     |

Use an embedded, redistributable Thai-capable font such as Noto Sans Thai. Verify actual Thai rendering, glyph coverage, licensing and production packaging before accepting the dependency implementation.

### **D17-04 — Localization approach**

Use a typed translation dictionary and React Context.

Do not add an internationalization framework for this issue unless the selected design is demonstrated to be inadequate.

The product has two supported languages and already contains localized metadata helpers. A small centralized translation layer is sufficient.

### **D17-05 — Integration with #14–#16**

The currently delivered application does not yet contain every Sprint 3 route.

Issue #17 owns the shared presentation foundations and final integration hardening. It does not acquire ownership of the underlying business capabilities from other issues.

Final regression must include those routes after their implementation becomes available.

## **9. Assumption Register**

| ID  | Assumption                                                         | Confidence | Action                                        |
| --- | ------------------------------------------------------------------ | ---------- | --------------------------------------------- |
| A01 | Sprint 3 staging remains the target branch                         | High       | Revalidate HEAD before branching              |
| A02 | Existing JSON report query is the authoritative PDF data source    | High       | Reuse `ReportingService.Search()`             |
| A03 | Current-page export satisfies intended PDF behavior                | Medium     | Confirm D17-01                                |
| A04 | Theme and language preferences are browser-local                   | High       | Use non-sensitive preference cookies          |
| A05 | Thai PDF rendering works with selected font/library                | Unverified | Execute font and PDF extraction tests         |
| A06 | Existing localized metadata schemas are sufficient                 | High       | Verify every consumer before changing schemas |
| A07 | Remaining Sprint 3 slices will integrate the shared UI foundations | Medium     | Coordinate with their respective owners       |

## **10. Implementation Approach**

### **10.1 PDF export architecture**

The essential design principle is that **JSON reports and PDF reports must use the same authorized application service**.

Shared security and data path

New implementation

The PDF renderer receives authorized aggregate data only. It must not have access to the database, raw request payloads or permission-management logic.

### **10.2 Frontend architecture**

Preferences are independent from authentication. Logging out clears private data but does not need to clear the selected language or theme.

## **11. Feature-by-Feature Plan**

### **T1 — Version the feature contracts**

Create a new feature documentation directory:

`docs/features/pdf-report-design-localization/`

| File to create           | Required contents                                        |
| ------------------------ | -------------------------------------------------------- |
| `sds.md`                 | Architecture, responsibilities and selected decisions    |
| `api-contract.md`        | PDF request, binary response, errors and authorization   |
| `data-contract.md`       | Existing aggregation and no-new-migration decision       |
| `ui-contract.md`         | Preferences, translations, status styles, responsiveness |
| `acceptance-criteria.md` | I17-AC01–12 mapped to canonical ACs                      |
| `sts.md`                 | Test setup, actions, assertions and expected results     |
| `dod.md`                 | Implementation, verification and review gates            |
| `plan.md`                | Approved implementation sequence                         |
| `verification.md`        | Actual execution results, initially Not Run              |

Complete these documents before modifying production behavior.

### **T2 — O21: Backend PDF export**

**Requirements:** FR-050, BR-054, BR-068, BR-072, AC-050.

#### **API contract**

POST

`/api/v1/reports/requests/pdf`

Authentication: Existing bearer authentication

**Request**

Reuse `reportSearchSchema` without introducing a separate filter definition.

```
{
  "dimension": "STATUS",
  "pageNumber": 1,
  "pageSize": 20,
  "search": [
    {
      "name": "status",
      "condition": "EQUAL",
      "value": "APPROVED"
    }
  ],
  "orderBy": "key asc"
}
```

**Successful response**

```
HTTP/1.1 200 OK
Content-Type: application/pdf
Content-Disposition: attachment; filename="request-report.pdf"
Cache-Control: no-store
```

Response body: PDF binary stream, not JSON, Base64 or a public storage URL.

Preserve the existing report contract:

| Property                   | Accepted value                                |
| -------------------------- | --------------------------------------------- |
| `dimension`                | STATUS, TYPE, DEPARTMENT, OUTCOME             |
| `pageNumber`               | 1–10000; default 1                            |
| `pageSize`                 | 1–100; default 20                             |
| `search`                   | Maximum 20 allowlisted conditions             |
| `status`                   | EQUAL, NOTEQUAL                               |
| `typeId`                   | EQUAL with UUID                               |
| `departmentId`             | EQUAL with UUID, ISNULL, ISNOTNULL            |
| `createdAt`                | GREATEROREQUAL, LESSER with UTC instant       |
| `searchTerm`               | Optional label search, maximum 200 characters |
| `orderBy`                  | key, label or count, ascending or descending  |
| Unknown request properties | Reject with 422                               |

Do not accept user IDs, role overrides, raw SQL, arbitrary column names, private fields or PDF template HTML.

#### **Backend execution flow**

1. Authenticate the request through the existing guard.
2. Parse JSON using the established reporting route conventions.
3. Validate using `reportSearchSchema`.
4. Invoke `ReportingService.Search(actor, query)`.
5. Allow that service to revalidate the authoritative current actor and permissions.
6. Validate the returned aggregate rows.
7. Pass only the validated aggregates and safe report criteria to the PDF renderer.
8. Generate the report using PDFKit.
9. Return the binary stream with the required headers.
10. Preserve the existing JSON error contract for failures detected before sending the PDF response.

#### **Files and responsibilities**

| File                                                                        | Action | Responsibility                                          |
| --------------------------------------------------------------------------- | ------ | ------------------------------------------------------- |
| `packages/contracts/src/reporting.ts`                                       | Verify | Reuse `reportSearchSchema` and aggregate schemas        |
| `apps/api/src/Domains/Reporting/Ports.ts`                                   | Modify | Define a small PDF renderer interface                   |
| `apps/api/src/Applications/Reporting/ReportingService.ts`                   | Modify | Add export orchestration that calls existing `Search()` |
| `apps/api/src/Infrastructures/Reporting/ReportPdfRenderer.ts`               | Create | Render authorized aggregate data                        |
| `apps/api/src/Presentations/Routes/ReportingRoutes.ts`                      | Modify | Register PDF endpoint and OpenAPI contract              |
| `apps/api/src/Presentations/createApplication.ts`                           | Modify | Allow approved PDF CORS preflight                       |
| `apps/api/src/Presentations/cors.ts`                                        | Verify | Existing Content-Disposition exposure                   |
| `apps/api/src/index.ts`                                                     | Modify | Wire renderer into production reporting service         |
| `apps/api/src/Infrastructures/Database/Repositories/ReportingRepository.ts` | Verify | Reuse current report SQL; no duplicate PDF query        |
| `apps/api/package.json`                                                     | Modify | PDF dependency and build configuration                  |
| `package-lock.json`                                                         | Modify | Reproducible dependency resolution                      |
| `apps/api/assets/fonts/`                                                    | Create | Embedded font and corresponding license                 |

The renderer interface belongs to the inner layer, while its PDFKit implementation belongs to Infrastructure. Domain code must not import PDFKit.

#### **PDF document content**

WORKFLOW & APPROVAL SYSTEM

# **Request Report**

Illustrative report · Synthetic data

Group by

**Status**

Date range

November 2026

Scope

Authorized aggregate

Page

1 of 1

| **Status**                | **Requests** |
| ------------------------- | ------------ |
| Draft                     | 3            |
| Pending approval          | 8            |
| Returned for revision     | 2            |
| Approved                  | 14           |
| Rejected                  | 1            |
| **Requests on this page** | **28**       |

Generated at: 30 November 2026, 15:29 (Bangkok)Page 1

Proposed PDF layout. Not an implemented or executed report.

Include report dimension, safe filter description, aggregate labels and counts, generated time and page scope.

Do not include requester email, confidential title, description, comments, attachments, internal identifiers that are unnecessary for the report, or private request payloads.

For zero matching groups, return a valid PDF stating that no groups match the criteria. Do not return a fake successful JSON response or a malformed empty PDF.

Complete bounded PDF generation before committing the HTTP success response, then stream the generated binary. This allows renderer failures to use the normal sanitized error response rather than returning a partial successful document.

#### **Database and migration plan**

**No new database migration is planned for #17.**

PDF is a read-only projection. Theme and language are browser-local preferences.

| Database item              | Action                    |
| -------------------------- | ------------------------- |
| `schema.ts`                | Verify only               |
| Existing reporting indexes | Verify only               |
| Migrations `0000`–`0017`   | Preserve                  |
| Migration journal          | Preserve                  |
| Seed data                  | Reuse synthetic test data |
| New PDF table              | Not required              |
| New preference table       | Not required              |
| Stored PDF files           | Not required              |

Migration verification must still run:

- Clean test database migration.
- Repeated migration execution without duplicate effects.
- Upgrade an existing disposable database from its prior schema.
- Verify pre-existing requests, report aggregates, decisions and attachments remain intact.
- Confirm PDF generation creates no persistent report or request records.

Do not generate an empty migration merely to satisfy the issue's full-stack description.

### **T3 — O21: Frontend PDF download**

The current HTTP transport reads successful responses as text. Consequently, directly using the existing JSON `httpFor()` method for a PDF would corrupt its binary content.

The current attachment download code already implements related authentication and binary download behavior. Extract and reuse that mechanism.

| File                                           | Action                                                |
| ---------------------------------------------- | ----------------------------------------------------- |
| `apps/web/app/api/http.ts`                     | Extend shared transport with binary response handling |
| `apps/web/app/api/requests.ts`                 | Reuse shared binary download implementation           |
| `apps/web/app/api/reporting.ts`                | Add authenticated PDF request                         |
| `apps/web/app/services/reportingService.ts`    | Add `exportReportPdf()`                               |
| `apps/web/app/modules/reports/ReportsPage.tsx` | Integrate export control and state                    |
| `apps/web/app/modules/reports/reportQuery.ts`  | Verify only; reuse existing normalized query          |
| `apps/web/app/lib/download.ts`                 | Create shared safe filename and Blob download utility |

The binary transport must retain:

- Existing bearer token handling.
- Single-flight refresh after an eligible 401 response.
- Maximum one authentication retry.
- `AbortSignal` support.
- Session-generation validation before reading or downloading bytes.
- JSON error envelope parsing for unsuccessful responses.
- Media type validation for PDF responses.
- Filename sanitization and object URL cleanup.

Do not add a second independent authentication retry system.

#### **Download state machine**

#### **Proposed UI interaction**

# **Reports**

Explore request totals within your access.

&#x20;Refresh

Approved

November 2026

Group by status

| Group    | Requests |
| -------- | -------- |
| Approved | 14       |

&#x20;Download current page as PDFInteractive UI concept using synthetic data; no real report is downloaded.

Disable duplicate export clicks while busy. Keep the report table and current filters intact after success or recoverable failure.

If the selected filters or authenticated identity change during generation, cancel or discard the outdated download. Never initiate a download belonging to a previous account.

### **T4 — O24: Dark Mode**

**Requirements:** FR-051, BR-071, AC-051, UI-01.

The existing `app.css` already contains light and dark variables. The missing implementation is persistent preference orchestration and consistent application across components.

#### **Theme behavior**

Theme preference

SystemLightDark

Simulated operating system

LightDark

**My Requests**

REQ-2026-0012

**Equipment purchase request**

&#x20;Pending approval

View details

System mode follows OS changes. Explicit Light or Dark overrides them.

#### **Implementation requirements**

- First visit selects System.
- System mode follows OS light/dark changes.
- Manual preference overrides System.
- Preference persists across reloads and navigation.
- Server rendering never accesses `window`, `localStorage` or `matchMedia`.
- Invalid or missing preference values fall back safely.
- Changing the theme does not remount the protected application, reset forms or trigger private data refetches.
- Logout preserves the non-sensitive preference.
- No conspicuous theme flash or hydration warnings.

#### **Selected SSR approach**

Use a root-level `data-theme` attribute initialized from the preference cookie.

Apply explicit light/dark token variants when selected. In System mode, use the CSS `prefers-color-scheme` media query for both semantic tokens and relevant Tailwind dark variants.

This avoids relying on a post-hydration effect to discover the initial theme.

| File                                                      | Action                                               |
| --------------------------------------------------------- | ---------------------------------------------------- |
| `apps/web/app/root.tsx`                                   | Modify document layout and preference initialization |
| `apps/web/app/modules/preferences/preferences.ts`         | Create typed preferences and pure parsing            |
| `apps/web/app/modules/preferences/preferencesContext.tsx` | Create provider and hook                             |
| `apps/web/app/components/preferences/ThemeControl.tsx`    | Create reusable selector                             |
| `apps/web/app/app.css`                                    | Extend existing semantic theme tokens                |
| `apps/web/app/modules/shell/AppShell.tsx`                 | Integrate accessible theme control                   |
| `apps/web/app/routes/settings/index.tsx`                  | Integrate theme settings                             |

Do not introduce a second provider that conflicts with the existing SessionProvider.

### **T5 — O25: Thai / English localization**

**Requirements:** FR-052, BR-070, BR-072, AC-052, NFR-009.

The existing implementation includes `preferredBrowserLocale()` and `resolveLocalizedText()`, but most interface text remains hardcoded in English.

For example, `RequestWizard.tsx` directly detects browser language. That would ignore a manually selected application language. Replace individual language detection calls with one shared preference source.

#### **Localization architecture**

#### **Initial language rules**

| Preference order                  | Result  |
| --------------------------------- | ------- |
| Saved explicit Thai               | Thai    |
| Saved explicit English            | English |
| `["th-TH", "en-US"]`              | Thai    |
| `["ja-JP", "en-US", "th-TH"]`     | English |
| `["ja-JP", "th-TH"]`              | Thai    |
| Unsupported languages only        | English |
| No supported request/browser hint | English |

For SSR, initialize from the saved preference or ordered `Accept-Language` hints. The first client render must use the same initial value as SSR. If no explicit preference exists, browser preference detection can reconcile missing or unsupported request hints after hydration.

Translate the document's `lang` attribute accordingly. Do not infer language from physical location.

#### **Translation files**

| File to create                                            | Responsibility                                     |
| --------------------------------------------------------- | -------------------------------------------------- |
| `apps/web/app/lib/i18n/en.ts`                             | Canonical English messages                         |
| `apps/web/app/lib/i18n/th.ts`                             | Thai messages using identical keys                 |
| `apps/web/app/lib/i18n/index.ts`                          | Typed translation and interpolation                |
| `apps/web/app/lib/i18n/errors.ts`                         | API code-to-message translation                    |
| `apps/web/app/lib/i18n/formatters.ts`                     | Shared time, calendar date and number presentation |
| `apps/web/app/components/preferences/LanguageControl.tsx` | Accessible Thai/English switch                     |

Use the English dictionary as the canonical translation-key set. Typecheck the Thai dictionary against it so missing or misspelled keys fail validation.

Example:

```
export const en = {
    "navigation.dashboard": "Dashboard",
    "navigation.requests": "My Requests",
    "status.PENDING": "Pending approval",
    "action.approve": "Approve",
    "action.reject": "Reject",
    "error.FORBIDDEN": "You do not have access to this content.",
} as const;
```

```
export const th = {
    "navigation.dashboard": "แดชบอร์ด",
    "navigation.requests": "คำขอของฉัน",
    "status.PENDING": "รอการอนุมัติ",
    "action.approve": "อนุมัติ",
    "action.reject": "ปฏิเสธ",
    "error.FORBIDDEN": "คุณไม่มีสิทธิ์เข้าถึงข้อมูลนี้",
} satisfies Record<keyof typeof en, string>;
```

Do not use translated labels as API values, React identity keys, route identifiers or state-machine conditions.

#### **Example language behavior**

Englishภาษาไทย

# **My Requests**

Dashboard

Reports

Settings

REQ-2026-0012

Equipment purchase

Pending approval

Department

Finance

Delivery location

Example configured field with an English-only label

API status remains PENDING in both languages.

#### **Configured metadata**

Reuse the existing shared function:

`resolveLocalizedText(value, locale)`

| Metadata               | Thai selected           | English selected |
| ---------------------- | ----------------------- | ---------------- |
| Request type name      | Thai, otherwise English | English          |
| Field label            | Thai, otherwise English | English          |
| Select option label    | Thai, otherwise English | English          |
| Configured description | Thai, otherwise English | English          |
| Stable option value    | Unchanged               | Unchanged        |
| User-written content   | Unchanged               | Unchanged        |

Do not automatically translate private user content, request titles, comments or department names that are not configured as localized values.

The existing report TYPE group label is a type code under Issue #11's approved contract. Preserve that wire behavior rather than silently substituting a localized name and changing sorting or label-search semantics.

#### **Date and time**

| Input type                 | Required presentation                    |
| -------------------------- | ---------------------------------------- |
| UTC timestamp              | Format using `Asia/Bangkok`              |
| Calendar-only `YYYY-MM-DD` | Preserve the original calendar date      |
| API date filter            | Retain existing UTC conversion semantics |
| Created/updated time       | Localized Bangkok instant                |
| SLA due time               | Localized Bangkok instant                |
| Decimal monetary string    | Reuse exact decimal-safe formatting      |

Example: `2026-11-30T08:00:00Z` displays as 15:00 Bangkok time.

Do not use a generic JavaScript Date conversion for calendar-only values if it can shift the date. Preserve the Gregorian calendar in date-entry and wire contracts; localized presentation must not change the submitted date.

#### **Error localization**

Map stable error codes to safe user-facing messages.

| HTTP status     | Required UI behavior                               |
| --------------- | -------------------------------------------------- |
| 400             | Invalid request feedback                           |
| 401             | Existing refresh/session-expiry handling           |
| 403             | Access denied                                      |
| 404             | Resource unavailable, without existence disclosure |
| 409             | Explain conflict and provide safe recovery         |
| 413             | Explain file/request size limitation               |
| 415             | Explain unsupported file type                      |
| 422             | Associate validation errors with affected fields   |
| 429             | Explain rate limitation                            |
| 500             | Safe generic failure and support/request ID        |
| 503             | Temporary service unavailable, retry               |
| Network failure | Recoverable connection feedback                    |

Reuse `presentFailure()` and `presentCollaborationFailure()` as presentation adapters instead of introducing another competing error handling system.

Translate `code` and `details[].code`. Preserve safe English fallback for unknown codes. Never expose arbitrary server exception text, raw SQL or stack traces.

#### **Screen localization inventory**

| Area                      | Existing paths to update                                             |
| ------------------------- | -------------------------------------------------------------------- |
| Public landing            | `modules/landing/LandingPage.tsx`, `routes/home.tsx`                 |
| Authentication            | `modules/auth/LoginForm.tsx`, `routes/auth/login.tsx`                |
| Shared shell              | `modules/shell/AppShell.tsx`, `navigation.ts`, `ProtectedLayout.tsx` |
| Dashboard                 | `modules/dashboard/DashboardPage.tsx`                                |
| Requests                  | `modules/requests/`                                                  |
| Reviews                   | `modules/reviews/`                                                   |
| Reports                   | `modules/reports/`                                                   |
| Admin request types       | `modules/admin/requestTypes/`                                        |
| Admin policies            | `modules/admin/policies/`                                            |
| Shared forms              | `components/forms/`                                                  |
| Shared collections        | `components/collections/`                                            |
| Settings                  | `routes/settings/index.tsx`                                          |
| Error boundaries          | `root.tsx`, `routes/unauthorized/index.tsx`                          |
| Remaining Sprint 3 routes | Integrate after #14–#16 become available                             |

All paths above are relative to `apps/web/app/`.

Include visible strings, placeholders, tooltip text, accessible names, headings, table captions, dialog confirmations, field validation and screen-reader announcements.

The implementation agent must produce a per-file translation inventory before claiming full translation coverage. Do not consider replacing only navigation labels sufficient.

### **T6 — R17: Responsive and accessible UI**

**Requirements:** FR-040, BR-071, BR-073, AC-040, UI-02, UI-07.

#### **Feature T6.1 — Semantic status components**

Create:

`apps/web/app/components/status/RequestStatusBadge.tsx`

Centralize status presentation rather than assigning individual color classes on every page.

Light theme

Draft

Pending approval

Returned

Approved

Rejected

Withdrawn

Dark theme

Draft

Pending approval

Returned

Approved

Rejected

Withdrawn

Proposed semantic appearance. Final token values require actual contrast verification.

Use the canonical state colors:

| State     | Color family | Semantic icon |
| --------- | ------------ | ------------- |
| DRAFT     | Neutral      | FileText      |
| PENDING   | Amber        | Clock         |
| RETURNED  | Blue         | Undo2         |
| APPROVED  | Green        | CheckCircle   |
| REJECTED  | Red          | XCircle       |
| WITHDRAWN | Dim neutral  | MinusCircle   |

Keep priority and overdue indicators separate from request status. Preserve `PriorityBadge.tsx` rather than assigning request-state meanings to priority levels.

Create a corresponding shared approval-task badge for task states where repeated presentation warrants reuse.

#### **Feature T6.2 — Responsive application shell**

Modify `AppShell.tsx`, reusing the existing mobile dialog and navigation role filtering.

DesktopTabletMobile

1440px: Expanded or collapsed desktop sidebar, table results.

| Breakpoint       | Required layout                                       |
| ---------------- | ----------------------------------------------------- |
| Below 768px      | Drawer navigation, compact cards, single-column forms |
| 768–1023px       | Narrower sidebar, adaptable forms and tables          |
| 1024px and above | Desktop sidebar, collapsible navigation, table layout |

Implement desktop collapse independently from mobile drawer state.

Ensure the drawer supports Escape, focus trapping, focus restoration, navigation-close behavior and background interaction prevention. If the viewport changes to desktop while the drawer is open, close it and restore a sensible focus target.

#### **Feature T6.3 — Main collections**

Reuse:

`apps/web/app/components/collections/RequestCollection.tsx`

This component already renders desktop rows and mobile cards using the same server result.

Do not create a separate mobile search API, filter state or result list.

Verify parity across:

| Behavior                  | Desktop and mobile   |
| ------------------------- | -------------------- |
| Record identity           | Same                 |
| Status                    | Same                 |
| Priority/due time         | Same when applicable |
| Authorized actions        | Same                 |
| Search/filter state       | Same                 |
| Sort/page behavior        | Same                 |
| Record access permissions | Same                 |

Use `min-w-0`, wrapping, break-word utilities, responsive grids and flex wrapping to eliminate page-wide horizontal overflow.

Admin tables may have constrained horizontal scrolling where their data cannot be presented meaningfully as cards.

#### **Feature T6.4 — Forms, tabs and dialogs**

Inspect and harden these existing components.

| Component                        | Required behavior                                                               |
| -------------------------------- | ------------------------------------------------------------------------------- |
| `RequestWizard.tsx`              | Keyboard navigation, step announcements, error focus, single-column mobile form |
| `FieldRenderer.tsx`              | Labels, hints and associated validation messages                                |
| `ManagedForm.tsx`                | Preserve input on recoverable failures                                          |
| `LineItemsEditor.tsx`            | Usable mobile rows and exact totals                                             |
| `RequestDetailTabs.tsx`          | Keyboard-operable four detail tabs                                              |
| `DecisionDialog.tsx`             | Focus trap, Escape, confirmation and focus return                               |
| `CollectionDialog.tsx`           | Accessible reusable collection/filter dialog                                    |
| `ConfigurationLookup.tsx`        | Keyboard-operable selection and result announcement                             |
| `WorkingAttachmentsUploader.tsx` | Accessible progress, validation and retry                                       |
| `DiscussionFilesPanel.tsx`       | Accessible download and comment states                                          |

For the four detail tabs, preserve their existing content and authorization behavior. Fix keyboard and focus behavior without changing what records may be retrieved.

#### **Feature T6.5 — Loading and error states**

Each relevant page must distinguish:

| State                     | Presentation                                       |
| ------------------------- | -------------------------------------------------- |
| Initial loading           | Skeleton or loading status                         |
| Background refresh        | Existing authorized content with refresh indicator |
| Empty dataset             | Explain that no records exist                      |
| No matches                | Explain that filters returned no results           |
| Validation error          | Field/page feedback                                |
| Forbidden                 | Safe access-denied state                           |
| Not found                 | Safe unavailable state                             |
| Recoverable network error | Retry with input/filter state preserved            |
| Session change            | Immediately remove previous account content        |

Do not render a failed request as a successful empty list.

#### **Feature T6.6 — Reduced motion**

Use Tailwind `transition-*`, `motion-safe:*` and `motion-reduce:*` utilities.

No animation may delay submission, approval, response handling or focus restoration. Motion for React is not necessary for the selected approach.

## **12. File-Level Change Sequence**

The following is the consolidated execution order. Paths not explicitly marked Create already exist in the inspected repository, except the remaining Sprint 3 files which must be identified after their owning issues merge.

| Order | Task | Files or directory                                 | Action                                   |
| ----- | ---- | -------------------------------------------------- | ---------------------------------------- |
| 1     | T1   | `docs/features/pdf-report-design-localization/`    | Create                                   |
| 2     | T1   | `docs/specs/test.md`, `traceability.md`            | Verify and reconcile applicable mappings |
| 3     | T2   | `apps/api/package.json`, root `package-lock.json`  | Modify                                   |
| 4     | T2   | `Domains/Reporting/Ports.ts`                       | Modify                                   |
| 5     | T2   | `Infrastructures/Reporting/ReportPdfRenderer.ts`   | Create                                   |
| 6     | T2   | `apps/api/assets/fonts/`                           | Create                                   |
| 7     | T2   | `Applications/Reporting/ReportingService.ts`       | Modify                                   |
| 8     | T2   | `Presentations/Routes/ReportingRoutes.ts`          | Modify                                   |
| 9     | T2   | `Presentations/createApplication.ts`               | Modify                                   |
| 10    | T2   | `apps/api/src/index.ts`                            | Modify composition                       |
| 11    | T2   | API/contract/PostgreSQL reporting tests            | Extend                                   |
| 12    | T3   | `apps/web/app/api/http.ts`, `requests.ts`          | Modify                                   |
| 13    | T3   | `apps/web/app/lib/download.ts`                     | Create                                   |
| 14    | T3   | `api/reporting.ts`, `services/reportingService.ts` | Modify                                   |
| 15    | T3   | `modules/reports/ReportsPage.tsx`                  | Modify                                   |
| 16    | T3   | Transport/report component tests                   | Extend                                   |
| 17    | T4   | `modules/preferences/`                             | Create                                   |
| 18    | T4   | `root.tsx`, `app.css`                              | Modify                                   |
| 19    | T4   | `components/preferences/ThemeControl.tsx`          | Create                                   |
| 20    | T4   | Shell and settings                                 | Modify                                   |
| 21    | T5   | `lib/i18n/`                                        | Create                                   |
| 22    | T5   | `components/preferences/LanguageControl.tsx`       | Create                                   |
| 23    | T5   | `requestPresentation.ts`, `formatDue.ts`           | Modify                                   |
| 24    | T5   | Delivered screen and shared component modules      | Modify                                   |
| 25    | T6   | `components/status/RequestStatusBadge.tsx`         | Create                                   |
| 26    | T6   | Shared shell, collections, forms, tabs, dialogs    | Modify                                   |
| 27    | T7   | Remaining Sprint 3 consumers                       | Integrate                                |
| 28    | T7   | Unit, API, PG and browser regression               | Execute                                  |
| 29    | T8   | Verification, README, `ai_use.md`                  | Update                                   |
| 30    | T8   | Independent review and feature PR                  | Verify                                   |

Backend architecture paths are relative to `apps/api/src/`; frontend module paths are relative to `apps/web/app/`.

The coding agent must not indiscriminately rewrite every file in a directory. Each changed file must correspond to a translation, theme, accessibility, PDF or integration requirement.

## **13. Security and Real-World Edge Cases**

### **PDF authorization matrix**

| Actor                 | Permitted PDF content                    | Prohibited content                         |
| --------------------- | ---------------------------------------- | ------------------------------------------ |
| Anonymous             | None                                     | All report data                            |
| Requester             | Own authorized aggregates                | Other requesters' private data             |
| Reviewer              | Currently permitted report scope         | Unauthorized or no-longer-entitled records |
| Administrator         | Policy-safe organizational aggregates    | Confidential request payloads              |
| Multi-role user       | Union of independently authorized scopes | Permissions not granted by actual roles    |
| Revoked/disabled user | None                                     | All protected report data                  |

The JSON report and PDF endpoint must produce the same permission result for an equivalent query.

### **Security enforcement chain**

1. Existing bearer authentication
2. Current account and session verification
3. Shared Zod validation
4. Authoritative reporting scope calculation
5. Database aggregation within permitted scope
6. Validated aggregate-only PDF rendering
7. Private, no-store binary response

### **Edge-case register**

| Case                              | Required protection                        | Verification    |
| --------------------------------- | ------------------------------------------ | --------------- |
| Foreign department filter         | Cannot widen requester/reviewer scope      | Real PG         |
| Hidden field/role injection       | Strict schema rejection                    | Contract/API    |
| Duplicate approval assignments    | Count each request once                    | Real PG         |
| Delegation or reassignment        | Use current report entitlement             | #14 integration |
| Session revoked                   | Reject direct PDF request                  | API/PG          |
| Logout during download            | Abort or discard prior-session binary      | Transport/E2E   |
| Account role changed mid-fetch    | Ignore outdated private responses          | E2E             |
| Repeated PDF click                | Prevent simultaneous duplicate UI requests | Component       |
| Empty report                      | Valid empty-state PDF                      | PDF parser      |
| Invalid binary response           | No download and recoverable error          | Transport       |
| Renderer failure                  | Sanitized error; no false success          | API             |
| Long report labels                | Wrap safely, no overlapping rows           | PDF visual test |
| Thai characters                   | Embedded font and readable output          | PDF test        |
| Invalid saved preference          | Safe defaults                              | Unit            |
| OS theme changes                  | Affect System mode only                    | Browser         |
| Missing Thai label                | English fallback                           | Unit/component  |
| Language change during draft edit | Preserve input and workflow state          | Component/E2E   |
| Long Thai/English strings         | No clipped actions or body overflow        | Browser         |
| Mobile drawer during resize       | Close correctly; restore focus             | Browser         |
| Reduced-motion preference         | Nonessential motion disabled               | Browser         |

Separate concurrent database changes from export inconsistencies. The PDF must reflect the authoritative data snapshot used by its own request. It cannot guarantee an older displayed report remains identical after another user changes the database unless a separate snapshot/version contract is introduced, which is outside this issue.

## **14. Test Plan**

All tests below are planned. No test execution or passing outcome is claimed.

### **Backend and PDF tests**

| Test ID     | Test file                                              | Setup/action                                        | Required assertion                                    |
| ----------- | ------------------------------------------------------ | --------------------------------------------------- | ----------------------------------------------------- |
| CT-01       | `packages/contracts/tests/reporting.test.ts`           | Valid and invalid PDF queries                       | Same normalized schema behavior as JSON reports       |
| EP-075      | `apps/api/tests/integration/reporting.test.ts`         | Authenticated PDF POST                              | 200, valid PDF binary                                 |
| API-07      | Same                                                   | Trigger auth/renderer failure                       | Safe error envelope, request ID, no-store             |
| API-10      | Same                                                   | Download PDF                                        | Correct MIME, safe disposition, no JSON wrapper       |
| FT-050-A    | Create `apps/api/tests/postgres/reportingPdf.test.ts`  | Requester exports authorized rows                   | Exact expected rows/counts                            |
| FT-050-B    | Same                                                   | Reviewer exports permitted rows                     | Exact reviewer scope                                  |
| FT-050-C    | Same                                                   | Administrator exports report                        | Aggregate-only output; no private fixture markers     |
| FT-050-D    | Same                                                   | Apply dimension/date/status/type/department filters | PDF and JSON agree under identical fixture state      |
| FT-050-E    | Same                                                   | Sort and paginate                                   | Correct ordered groups for exported page              |
| FT-050-F    | Same                                                   | Empty result                                        | Valid PDF with no fabricated counts                   |
| SEC-10-A    | Same                                                   | Manipulated foreign filters                         | No foreign-only groups or counts                      |
| SEC-10-B    | Same                                                   | Revoke identity before PDF request                  | Request denied                                        |
| FT-050-G    | Same                                                   | Concurrent scope/data change                        | One internally consistent authorized query result     |
| PDF-UNIT-01 | Create `apps/api/tests/unit/reportPdfRenderer.test.ts` | Generate multi-page report                          | Parseable PDF, complete rows, no clipping             |
| PDF-UNIT-02 | Same                                                   | Thai and long labels                                | Embedded glyphs and readable text                     |
| PDF-UNIT-03 | Same                                                   | Renderer failure injection                          | Error propagates safely, no partial successful result |

PDF verification must parse the generated document and inspect its actual content. Checking only the `%PDF` signature is insufficient to prove report accuracy or privacy.

For scope tests, assert against independently known fixture counts, not only equality between JSON and PDF. Otherwise, the same authorization defect in the shared query could make both endpoints agree incorrectly.

### **Frontend binary transport tests**

Extend `apps/web/tests/unit/http.test.ts`.

| ID     | Scenario                               | Assertion                               |
| ------ | -------------------------------------- | --------------------------------------- |
| BIN-01 | Successful PDF                         | Binary preserved without JSON parsing   |
| BIN-02 | First request receives 401             | Existing refresh mechanism retries once |
| BIN-03 | Refresh fails                          | Session handled safely; no download     |
| BIN-04 | Response MIME is JSON/HTML despite 200 | Reject invalid PDF response             |
| BIN-05 | Unsafe filename                        | Sanitized output filename               |
| BIN-06 | Abort during download                  | No object URL or anchor action          |
| BIN-07 | Session generation changes             | Prior account binary discarded          |
| BIN-08 | Completed or failed download           | Object URLs released                    |
| BIN-09 | Attachment download regression         | Existing attachment behavior preserved  |

Extend `apps/web/tests/components/reports.test.tsx` to verify busy states, duplicate-click prevention, filter retention, retry and cancellation.

### **Theme and localization tests**

| Test ID | Test file                                               | Assertions                                         |
| ------- | ------------------------------------------------------- | -------------------------------------------------- |
| PREF-01 | Create `apps/web/tests/unit/preferences.test.ts`        | Strict allowed preference values and safe fallback |
| FT-051  | Create `apps/web/tests/components/preferences.test.tsx` | Persistent System/Light/Dark and OS updates        |
| UI-03   | New preference browser spec                             | No hydration errors or incorrect initial theme     |
| FT-052  | Preferences and i18n tests                              | Language order, manual override, persistence       |
| UI-04   | Create `apps/web/tests/unit/i18n.test.ts`               | Thai/English keys, fallback and interpolation      |
| I18N-01 | Same                                                    | Translation-key completeness                       |
| I18N-02 | Same                                                    | Error code and detail-code mapping                 |
| I18N-03 | Same                                                    | UTC instant formatted in Bangkok                   |
| I18N-04 | Same                                                    | Calendar-only date remains unchanged               |
| I18N-05 | Existing request wizard tests                           | Language change preserves form values              |
| UI-24   | Existing metadata and component tests                   | Thai fallback and long labels                      |
| SEC-14  | Browser SSR checks                                      | No private data or credentials serialized          |

### **Responsive and accessibility tests**

| Test ID | Existing/new file                               | Assertions                                    |
| ------- | ----------------------------------------------- | --------------------------------------------- |
| FT-040  | Create `e2e/design-localization.spec.ts`        | Core views usable across all required widths  |
| UI-02   | Create status badge component test              | Correct text, icons and semantic styling      |
| UI-16   | `requestCollection.test.tsx`                    | Desktop/mobile authorized action parity       |
| UI-20   | Affected component tests                        | Loading, empty, errors and safe recovery      |
| UI-21   | Shell/dialog/wizard tests                       | Keyboard, focus trap and restoration          |
| UI-23   | `e2e/design-localization.spec.ts`               | No page-wide overflow at 390, 820, 1440px     |
| UI-24   | Same                                            | Long localized labels and theme contrast      |
| OPS-05  | Cross-screen verification                       | Complete Thai/English and dark/light coverage |
| OPS-06  | Automated and manual accessibility verification | Accessible names, focus and reduced motion    |

### **Required E2E journeys**

| Test   | File                                                                               | Flow                                                                          |
| ------ | ---------------------------------------------------------------------------------- | ----------------------------------------------------------------------------- |
| E2E-12 | `e2e/reporting-dashboard-timeline.spec.ts`, `comments-private-attachments.spec.ts` | Authorized report export and attachment privacy                               |
| E2E-13 | `e2e/design-localization.spec.ts`                                                  | Desktop/tablet/mobile navigation, wizard, tabs, review confirmation and cards |
| E2E-14 | Create `e2e/preferences.spec.ts`                                                   | Dark/Thai first visit, explicit overrides, reload and OS change               |
| E2E-15 | `e2e/auth.spec.ts` and report browser tests                                        | Logout/account switch during outstanding data requests                        |

Use real application routes and the guarded synthetic PostgreSQL environment for integrated business flows. Mocking the backend is acceptable for isolated frontend error-state tests but does not satisfy real-PG authorization or integrated export acceptance.

## **15. tests.md Update Plan**

This repository uses `docs/specs/test.md`, not the `tests.md` path from the earlier TokTickIT repository.

Preserve the existing master Test DD format and canonical test IDs. Put detailed implementation-level test cases into the new feature `sts.md`.

| Canonical test            | Initial status                               |
| ------------------------- | -------------------------------------------- |
| FT-040                    | Planned                                      |
| FT-050                    | Planned                                      |
| FT-051                    | Planned                                      |
| FT-052                    | Planned                                      |
| EP-075                    | Planned                                      |
| CT-01, API-07, API-10     | Existing coverage plus planned PDF cases     |
| SEC-10, SEC-14            | Existing coverage plus planned PDF/SSR cases |
| UI-02–04                  | Planned extension                            |
| UI-16, UI-19–21, UI-23–24 | Planned extension                            |
| E2E-12–15                 | Planned extension                            |
| OPS-05, OPS-06            | Planned                                      |

Do not overwrite earlier feature-specific passing evidence when adding #17 coverage. Separate historical passed cases from newly planned assertions.

Each STS test row must include its requirement ID, setup, action, expected result, automated test path and actual final execution status.

## **16. Documentation Plan**

| Document                       | Required change                                                   |
| ------------------------------ | ----------------------------------------------------------------- |
| Feature SDS                    | PDF authorization flow and preferences architecture               |
| API contract                   | Existing shared filter schema and binary endpoint                 |
| Data contract                  | No new persistence; existing report scope                         |
| UI contract                    | Preference behavior, localization and responsive layout           |
| Acceptance criteria            | Numbered I17-AC01–12                                              |
| STS                            | Exact test cases and assertions                                   |
| DoD                            | Completion, environment and review gates                          |
| `docs/specs/specifications.md` | Verify only unless an approved clarification is required          |
| `docs/specs/api-specs.md`      | Reconcile implementation details without altering frozen behavior |
| `docs/specs/ui-specs.md`       | Reconcile any approved implementation clarifications              |
| `docs/specs/system-sds.md`     | Update affected component architecture                            |
| `docs/specs/traceability.md`   | Map feature contracts, files and actual test coverage             |
| `README.md`                    | PDF, theme/language usage and new dependency/setup information    |
| `ai_use.md`                    | Append actual user prompts and AI-assisted work                   |
| `verification.md`              | Commit-specific execution results and outstanding failures        |

Record the PDF library and preference-persistence design in the feature SDS. If the repository's architecture governance requires a separate ADR for either decision, record that before implementation.

No agent may fabricate human reviewer approval or mark unexecuted tests Passed.

## **17. Evidence and Release Plan**

### **Phase A — Verify baseline**

Run from the local repository root:

```
git fetch origin --prune
git status --short
git rev-parse origin/sprint-3-staging
git log -5 --oneline origin/sprint-3-staging

node --version
npm --version
docker version
docker compose version
```

If the staging HEAD has changed, inspect the new commits and affected paths before using this plan. Do not revert or overwrite existing user modifications.

After approval, create the feature branch:

```
git switch -c feature/17-pdf-report-design-localization origin/sprint-3-staging
```

If the branch has been created in the meantime, inspect it and reuse it instead of recreating it.

### **Phase B — Baseline application verification**

```
npm ci
npm run check
```

Expected outcome: typecheck, lint, ordinary tests and workspace builds pass.

Record failures that existed before Issue #17 changes separately from regressions introduced by its implementation.

### **Phase C — PostgreSQL migration and integration**

Use the repository's existing guarded `.env.test` configuration and disposable `workflow_test` database. Do not point tests at development or production data.

```
$env:NODE_ENV = "test"
$env:RUN_BUILT_HTTP_SMOKE = "1"

npm run db:test:up
npm run db:test:migrate
npm run db:test:migrate
npm run db:test:seed
npm run test:integration
```

Expected outcomes:

- Existing migrations apply successfully.
- Repeated migration is safe.
- No new #17 migration is required.
- Reporting scope assertions pass.
- Existing workflow, attachment and authentication tests remain passing.

### **Phase D — Focused browser verification**

```
npm run test:e2e:install

npm run test:e2e -- e2e/preferences.spec.ts
npm run test:e2e -- e2e/design-localization.spec.ts
npm run test:e2e -- e2e/reporting-dashboard-timeline.spec.ts
```

Run the complete regression suite afterward:

```
npm run check
npm run test:release
npm run test:integration
npm run test:e2e
```

Do not run another build concurrently with Playwright when both commands write to the same application build directory. Issue #12's historical verification record documents a failure caused by this condition.

Use fresh isolated database fixtures for the final browser run. Earlier #12 evidence also documents accumulated fixture data breaking a paged request-type lookup.

### **Phase E — Production packaging verification**

PDFKit introduces a backend runtime dependency and font assets. The current API and deployment Dockerfiles copy the API workspace into the built image, but the new assets and dependency must still be verified in the actual container.

| Check                | Expected result                                                   |
| -------------------- | ----------------------------------------------------------------- |
| API production build | PDFKit resolves at runtime                                        |
| API bundling         | PDFKit is externalized where necessary to preserve package assets |
| Docker build         | Embedded font and license included                                |
| Built API execution  | Authorized PDF generated successfully                             |
| PDF font test        | Thai labels render correctly                                      |
| CI                   | No missing module, font path or filesystem permission error       |

Verify both the standalone API image and combined deployment image. Avoid relying on host-installed fonts or external network font downloads at runtime.

### **Required evidence**

| Evidence                                     | Proves                              |
| -------------------------------------------- | ----------------------------------- |
| PDF sample generated from synthetic fixtures | Actual document layout              |
| Parsed PDF test result                       | Actual aggregate contents           |
| PostgreSQL authorization tests               | Scope and count correctness         |
| Desktop/tablet/mobile screenshots            | Visual layout                       |
| Keyboard and focus tests                     | Interaction accessibility           |
| Light/dark screenshots                       | Theme rendering                     |
| Thai/English screenshots                     | Visible localization                |
| SSR HTML checks                              | Absence of serialized private data  |
| Account-switch browser tests                 | Stale data prevention               |
| Build and CI logs                            | Integration and packaging           |
| Reviewed PR and commit SHA                   | Governance and release traceability |

Screenshots are supplementary evidence. They do not replace assertions about authorization, data scope or keyboard behavior.

## **18. Commit Plan**

Follow the repository's `<type>(<scope>): <short message>` convention.

| Commit | Proposed subject                                          | Task          |
| ------ | --------------------------------------------------------- | ------------- |
| C01    | `docs(issue17): define report and UI contracts`           | T1            |
| C02    | `feat(reporting): implement authorized PDF export`        | T2            |
| C03    | `feat(reports): add authenticated PDF download`           | T3            |
| C04    | `feat(theme): persist SSR-safe theme preferences`         | T4            |
| C05    | `feat(i18n): establish Thai and English localization`     | T5 foundation |
| C06    | `feat(i18n): localize request and review workflows`       | T5 consumers  |
| C07    | `feat(i18n): localize reports and administration`         | T5 consumers  |
| C08    | `feat(ui): unify semantic status presentation`            | T6            |
| C09    | `fix(ui): harden responsive and accessible workflows`     | T6            |
| C10    | `test(issue17): verify integrated product experience`     | T7            |
| C11    | `docs(issue17): record verification and release evidence` | T8            |

Each implementation commit must contain its relevant focused tests and documentation changes. C10 is for integrated regression coverage, not a place to postpone all feature tests.

Run focused verification before each commit and inspect the diff for unrelated changes.

### **Release workflow**

- `feature/17-pdf-report-design-localization` — implementation
- `sprint-3-staging` — independent teammate review and integration
- `dev` — integrated regression and reviewed promotion
- `main` — reviewed production release

Do not push directly to `dev` or `main`. Feature PR description must include `Closes #17`, implementation scope, tests executed, environment, evidence and known limitations.

## **19. User Actions Required**

| Action                                              | Timing                      | Impact                                                           |
| --------------------------------------------------- | --------------------------- | ---------------------------------------------------------------- |
| Approve proposed PDF pagination behavior            | Before T2                   | Resolves export-scope ambiguity                                  |
| Approve proposed implementation choices             | Before implementation       | Freezes library, preference storage and translation architecture |
| Coordinate #14–#16 consumer integration             | During Sprint 3             | Required for final app-wide acceptance                           |
| Provide access to a working Docker test environment | Before PG/browser execution | Required for real integration evidence                           |
| Independent teammate review                         | After implementation        | Required before feature merge                                    |
| Reviewed release approval                           | After integration           | Required before production promotion                             |

No production credentials or external PDF-generation service are necessary for the proposed implementation.

## **20. Debugging Guide**

| Failure                                | Check first                                     | Likely cause                                   | Required resolution                          |
| -------------------------------------- | ----------------------------------------------- | ---------------------------------------------- | -------------------------------------------- |
| PDF returns 404                        | `ReportingRoutes.ts` and production composition | Route not registered                           | Correct wiring                               |
| PDF browser request fails before POST  | `createApplication.ts:71`                       | Missing PDF preflight allowlist                | Extend exact reporting route condition       |
| PDF contains invalid bytes             | `http.ts`                                       | JSON/text parsing of binary                    | Use shared binary response path              |
| Filename unavailable                   | CORS and response headers                       | Header not exposed                             | Verify existing Content-Disposition exposure |
| PDF counts differ                      | Normalized query and repository results         | Different filter or pagination state           | Reuse exact query                            |
| Foreign records appear                 | `ReportingService.Search()`                     | Authorization bypass                           | Remove independent export path               |
| Thai PDF characters missing            | Renderer font configuration                     | Missing glyph or asset                         | Embed and verify Thai-capable font           |
| PDF fails only in Docker               | Build output and dependency asset paths         | Missing runtime package/font asset             | Correct packaging                            |
| Dark theme flashes                     | Root SSR attributes and CSS                     | Theme applied after first paint                | Correct initial theme resolution             |
| Theme resets                           | Cookie parsing and provider                     | Preference not persisted                       | Correct shared preference writer             |
| Thai selection resets                  | Locale consumer                                 | Direct browser detection overrides user choice | Replace with shared locale context           |
| API rejects translated status          | Form/query values                               | Localized display text used as enum            | Restore canonical API key                    |
| Date shifts by one day                 | Shared formatter                                | Instant/date-only confusion                    | Preserve calendar-only date                  |
| Mobile page overflows                  | Element bounding boxes                          | Fixed width or long unwrapped content          | Fix responsible container                    |
| Dialog loses focus                     | Dialog lifecycle                                | Missing restoration or premature unmount       | Fix focus management                         |
| Account A data appears under B         | Session generation and asynchronous state       | Outdated response accepted                     | Abort and ignore stale generation            |
| Browser test locator ambiguous         | Playwright trace                                | Multiple localized or similarly named controls | Use correct semantic locator                 |
| PostgreSQL test fails before execution | Test environment guard                          | Invalid/missing test configuration             | Correct environment; never disable guard     |

Before changing implementation in response to a test failure, classify it as an implementation defect, test defect, test-data defect, environment failure, requirement misunderstanding or flaky test.

Do not weaken assertions or increase timeouts merely to make CI pass.

## **21. Final Traceability Audit**

### **Plan review passes**

The planning skill requires separate, sequential Scrutinize, review-agent, code-review, thermo-nuclear and review-pr passes.

The standalone instructions for the first four review skills were not accessible at their expected filesystem paths. I therefore applied their review objectives manually using the available planning and review-pr instructions, but cannot represent those as completed standalone skill executions.

| Review axis               | Result                               | Findings                                                                          |
| ------------------------- | ------------------------------------ | --------------------------------------------------------------------------------- |
| Scrutinize objectives     | Manual assessment                    | Reuse report query, CSS tokens and existing collection foundations                |
| Review-agent objectives   | Manual assessment                    | Identified missing PDF preflight registration and binary transport requirements   |
| Code-review — Standards   | Manual assessment                    | Preserve Clean Architecture, OOP, TypeScript, workspace and styling standards     |
| Code-review — Spec        | Manual assessment                    | PDF pagination clarification required                                             |
| Thermo-nuclear objectives | Manual assessment                    | Avoid duplicate authorization, unnecessary persistence and excessive abstractions |
| Review-pr                 | Applicable planning checks performed | Remaining mandatory verification and integration gaps identified                  |
| Runtime execution         | Not Run                              | No implementation or execution performed                                          |

### **Consolidated blocking findings**

These findings describe planning or final-acceptance gates, not defects introduced by an implementation that has not yet occurred.

| ID  | Finding                                                                           | Evidence                                                                         | Resolution                                                                             |
| --- | --------------------------------------------------------------------------------- | -------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------- |
| B01 | PDF export pagination semantics remain ambiguous                                  | API §6.8 and existing paginated report contract                                  | Approve D17-01                                                                         |
| B02 | New PDF endpoint requires preflight registration                                  | `createApplication.ts:71` currently recognizes report search, not PDF            | T2 exact route extension                                                               |
| B03 | Existing JSON transport cannot directly consume PDF binary                        | `http.ts` reads response body as text                                            | T3 shared binary transport                                                             |
| B04 | Reviewer report integration with delegation is incomplete as a final-product gate | #14 remains open; current report scope uses assigned actionable reviewer records | Integrate and verify #14 ownership changes without adding another export scope         |
| B05 | Full-product localization cannot be accepted before remaining screens exist       | #14–#16 are open                                                                 | Complete T7 consumer integration                                                       |
| B06 | Mandatory standalone review skill coverage is incomplete                          | Four standalone skill instruction files unavailable                              | Execute the required sequential skill review in the implementation agent's environment |

B02 and B03 have explicit remediation in the proposed implementation and do not require further architecture decisions.

### **Non-blocking findings**

| ID   | Finding                                                              | Planned treatment                                            |
| ---- | -------------------------------------------------------------------- | ------------------------------------------------------------ |
| NB01 | Theme variables already exist                                        | Extend rather than replace                                   |
| NB02 | Localized metadata helper already exists                             | Reuse throughout the frontend                                |
| NB03 | Desktop/mobile collection foundation already exists                  | Verify parity rather than rebuild                            |
| NB04 | Historical verification documents have older issue/reviewer statuses | Preserve historical records; record current state separately |
| NB05 | No database migration is needed for the selected design              | Document and verify no schema drift                          |

### **Final requirement coverage**

### **Planned feature coverage**

O21 — PDF Report Export

Mapped

O24 — Dark Mode

Mapped

O25 — Thai / English UI

Mapped

R17 — Responsive & Polished UX

Mapped

Issue ACs mapped

# **12/12**

Features implemented in this task

# **0/4**

Planning coverage only. This does not represent passed tests or completed implementation.

| Requirement         | Implementation tasks | Verification                                 | Current status   |
| ------------------- | -------------------- | -------------------------------------------- | ---------------- |
| FR-040 / AC-040     | T5, T6, T7           | FT-040, UI-16/20/21/23/24, E2E-13/15, OPS-06 | Planned          |
| FR-050 / AC-050     | T2, T3               | FT-050, EP-075, API-07/10, SEC-10, E2E-12    | Decision pending |
| FR-051 / AC-051     | T4, T6               | FT-051, UI-02/03/24, E2E-14                  | Planned          |
| FR-052 / AC-052     | T5, T7               | FT-052, UI-04/24, E2E-14, OPS-05             | Planned          |
| BR-054/068          | T2, T7               | Real PG and negative PDF scope tests         | Planned          |
| BR-070              | T5                   | Metadata fallback and dictionary tests       | Planned          |
| BR-071              | T4, T6               | Theme, contrast and keyboard checks          | Planned          |
| BR-072              | T2, T3, T5           | Safe API and frontend error tests            | Planned          |
| BR-073              | T3, T5, T6           | Error/recovery and component tests           | Planned          |
| Release obligations | T8                   | CI and independent review                    | Not Run          |

The 12 top-level issue criteria are mapped, but complete clause-level verification of every affected screen and consumer remains outstanding. The full-document and per-file localization audit must be completed against the actual implementation baseline before declaring the plan decision-free.

## **Final verdict — Needs Discussion**

The issue is sufficiently researched to begin planning the independent implementation packets, but I would not yet hand the entire plan to an autonomous coding agent as unconditionally ready.

The proposed decisions I made without your explicit approval are:

- Export the currently displayed report page rather than all matching pages.
- Use PDFKit with embedded Thai-capable fonts.
- Use SSR-compatible preference cookies rather than database persistence.
- Use a typed translation dictionary and React Context instead of an additional localization library.
- Avoid new database migrations.

**My recommendation is to approve these five decisions**, provided that current-page PDF export matches your intended user experience. The remaining requirements can then follow the existing architecture without unnecessary redesign.

No repository files, GitHub issues, branches or pull requests were modified during this planning task.
reflection/output: Read the current issue, feature contracts, supplied plan and existing working tree. Coordinated bounded planning and implementation agents, preserved prior work, repaired the system-theme startup flash and localized browser assertions, and continued actual regression verification. The user authorized feature-scoped commits and pushing the existing feature branch. Actual test outcomes and remaining teammate-review and integration gates are recorded in docs/features/pdf-report-design-localization/verification.md.


## Issue #17 assistance

@kittipichcha
prompt: And you are an orchestrator agent so spawn sub agent and coordinate them too 
reflection/output: Read the current issue, feature contracts, supplied plan and existing working tree. Coordinated bounded planning and implementation agents, preserved prior work, repaired the system-theme startup flash and localized browser assertions, and continued actual regression verification. The user authorized feature-scoped commits and pushing the existing feature branch. Actual test outcomes and remaining teammate-review and integration gates are recorded in docs/features/pdf-report-design-localization/verification.md.
