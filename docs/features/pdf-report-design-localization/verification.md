# PR #101 post-1804151 independent-review remediation — 2026-12-06

**Verified source and tests:** `fc0e74d4a5a8d1ba688d16a4c45d05d5c7363b5e` (scoped commits `b156b80`, `6ae7036`, `6a6d10c`, and `fc0e74d` atop `18041516bf040e246b0fdac6518f793ec8a841e9`). **Documentation revision:** recorded by the dedicated `docs(issue-17): synchronize final regression evidence` commit immediately atop `fc0e74d4a5a8d1ba688d16a4c45d05d5c7363b5e` without modifying application, contract, or test files. **Branch:** `feature/17-sprint-3-full-stack-pdf-reports-responsive-ui-dark-mode-i18n` targeting `sprint-3-staging`. Earlier historical sections below remain unchanged.

## Addressed findings (`1804151..fc0e74d`)

- **IR-B01 (`b156b80`):** Replaced hardcoded English `{ Code: "code", Name: "name" }` keys in `RequestTypesListPage.tsx` with `{ [t("admin.code")]: "code", [t("admin.name")]: "name" }` so `RequestCollection` renders accessible sort buttons in both English and Thai while sending canonical `code`/`name` sort fields (`IR-07A`–`IR-07D` in `apps/web/tests/components/adminRequestTypes.test.tsx`). Audited all sibling `RequestCollection` sort callers (`AdminDepartmentsPage`, `AdminUsersPage`, `ConfigurationListPage`, `RequestListPage`, `ReviewQueuePage`); all already used localized column keys.
- **IR-B02 (`6ae7036`):** Decoupled approval-task fetching from localization in `ReviewTaskPage.tsx` (`useEffect` dependencies `[eligible, taskId, generation, key]`), replaced pre-translated `error: string` with semantic `TaskErrorKey` (`"reviews.CouldNotLoadThisTaskPleaseTryAgain" | "reviews.ThisTaskIsUnavailable"`), updated `onUnavailable` to store semantic `errorKey`, and translated task-load errors at render time. Locale changes preserve loaded task/request data, the mounted `DecisionActions` instance, typed decision reason, `DecisionAttempt` idempotency keys, pending/accepted decision state, `requestId`, and session/generation isolation guards (`IR-08A`–`IR-08F` in `apps/web/tests/components/reviewTask.test.tsx`).
- **IR-B03 (this commit + PR/Issue sync):** Synchronized `verification.md`, `sts.md`, `plan.md`, `docs/specs/test.md`, `docs/specs/traceability.md`, `apps/web/I18N_INVENTORY.md`, `ai_use.md`, the PR `#101` description, and Issue `#17` verification evidence to `fc0e74d4a5a8d1ba688d16a4c45d05d5c7363b5e`.
- **IR-N01 (`6a6d10c`):** Added `max-w-full min-w-0` and `wrap-anywhere` constraints to `ReportsPage.tsx` applied-filter and label chips plus `min-w-0` flex shrinking on the report search form, verified with 200-character unbroken English and Thai search strings in `apps/web/tests/components/reports.test.tsx` and `390px` `expectNoPageOverflow` in `e2e/responsive-a11y.spec.ts` (`IR-09`).
- **IR-N02 & IR-N04 (`fc0e74d`):** Replaced translated list and enable/disable error strings in `RequestTypesListPage.tsx` with semantic `listFailure` and `toggleFailure` state, removed `locale` and `t` from the list-loading `useEffect`, and derived localized feedback and `requestId` at render time without locale-triggered refetches (`IR-07D`, `IR-09` in `apps/web/tests/components/adminRequestTypes.test.tsx`).
- **IR-N03 (`fc0e74d`):** Extended `ISelection` in `configurationService.ts` with optional language-neutral `code`, `name`, and `labelKey` metadata plus `formatSelectionLabel(item, locale)`, and removed `locale` and `t` from fetch effects in `ConfigurationLookup.tsx` and `ConfigurationReference.tsx` while storing semantic `lookupFailure` so open lookup dialogs, search terms, selections, localized type names, and errors survive locale switches without refetching (`IR-09` in `apps/web/tests/components/policies.test.tsx` and `apps/web/tests/unit/configurationLocalization.test.ts`).
- **IR-N05 (`fc0e74d`) & IR-N06 (deferred):** Clarified in `apps/web/I18N_INVENTORY.md` that report `STATUS`/`OUTCOME` display labels are localized while `searchTerm: { name: "label", value }` matches canonical server-side aggregate labels without changing frozen query semantics (`IR-N05`). Stable column-ID refactoring in `RequestCollection` remains deferred to a future bounded cleanup (`IR-N06`).

## Final verification ledger (`fc0e74d4a5a8d1ba688d16a4c45d05d5c7363b5e`)

| Gate | Command / Scope | Observed outcome | Evidence |
| --- | --- | --- | --- |
| Clean install | `npm ci` (Windows, Node.js `24`, npm `11`) | Passed (exit `0`) | `artifacts/issue17/round3-npm-ci.log` |
| Dependency audit (`IR-V01`) | `npm audit --omit=dev --json`; `npm audit --json`; `npm ls zod` | `zod@4.6.6` in `@workflow/api` and `@workflow/contracts` (`deduped`); **0** production advisories; **12** dev-only advisories (`1` critical `cross-spawn` via ESLint, `1` high `ws` via `jsdom`, `10` moderate) tracked in [Issue #102](https://github.com/oangsa/approval-system/issues/102) | `artifacts/issue17/round3-audit-prod.json`; `artifacts/issue17/round3-audit-all.json`; `artifacts/issue17/round3-zod-ls.txt` |
| Targeted Vitest | `npm exec -- vitest run apps/web/tests/components/{adminRequestTypes,reviewTask,reports,decisionActions,policies}.test.tsx` | Passed: **5 files / 73 tests** (`0` failed, `0` skipped) | `artifacts/issue17/round3-targeted-vitest.log` |
| Full workspace check | `npm run check` | Passed: workspace/root `typecheck`, `eslint`, **107 files / 950 tests** (`0` failed, `0` skipped), and `@workflow/api`, `@workflow/web`, `@workflow/contracts` builds | `artifacts/issue17/round3-check.log` |
| PostgreSQL migration, init & integration | Guarded disposable PG 18 reset (`127.0.0.1:55439`, SQL `data_directory` verified) -> `db:test:migrate` -> `test:initialization` -> `db:test:seed` -> `RUN_BUILT_HTTP_SMOKE=1 npm run test:integration` | Passed: migration + **1/1** initialization test + **31 files / 323 tests** (`0` failed, `0` skipped, including built HTTP smoke) | `artifacts/issue17/round3-pg-migrate.log`; `artifacts/issue17/round3-initialization.log`; `artifacts/issue17/round3-pg-seed.log`; `artifacts/issue17/round3-integration.log` |
| Release harness | `npm run test:release` (Git Bash in `PATH`, fake cloud commands) | Passed: **14/14 tests** (`0` failed, `0` skipped) | `artifacts/issue17/round3-release.log` |
| Browser E2E | Guarded disposable PG 18 reset -> `db:test:migrate` -> `db:test:seed` -> `npm run test:e2e` | Passed: **84/84 Chromium tests** (`6.2m`, `0` failed, `0` skipped, including `390px` 200-char unbroken EN/TH report chip overflow checks) | `artifacts/issue17/round3-browser-migrate.log`; `artifacts/issue17/round3-browser-seed.log`; `artifacts/issue17/round3-e2e.log` |
| Independent code review | Read-only `review-pr` subagent audit (`Scrutinize`, `Review-Agent`, `AGENTS.md`) on `1804151..fc0e74d` | **Approve — Zero blocking or non-blocking defects found**; all gates passed on the first run with zero retries or test weakenings | Subagent review transcript |
| External gates (`IR-V02`, `IR-V03`) | Hosted GitHub Actions on pushed head, `@oangsa` independent teammate re-review, and manual clause-level `OPS-05`/`OPS-06` sign-off | Prior source revision `1804151` passed hosted Verification run `47602689806` (including PG 17 and all 3 Docker image builds); post-push CI on the final commit, `@oangsa` approval, manual acceptance, and reviewed `feature -> sprint-3-staging -> dev -> main` promotion remain pending | PR `#101` · Issue `#17` |

---

# PR #101 independent-review remediation — 2026-12-06

**Verified source and tests:** `18041516bf040e246b0fdac6518f793ec8a841e9` (scoped commits `2328f04`, `2cc58e1`, `dfa13a0`, `e83b3fd`, `40955bb`, and `1804151` atop reviewed baseline `e6de046364230f6f3f401be91789d846da3af48f`). **Documentation revision:** recorded by the dedicated `docs(issue-17): record final remediation verification` commit immediately atop `18041516bf040e246b0fdac6518f793ec8a841e9` without modifying application, contract, or test files. **Branch:** `feature/17-sprint-3-full-stack-pdf-reports-responsive-ui-dark-mode-i18n` targeting `sprint-3-staging`. Earlier historical sections below remain unchanged.

## Addressed findings

- **IR-B01 (`2328f04`):** Added `--destructive-foreground` (`oklch(1 0 0)` in light, `oklch(0.205 0 0)` in explicit `.dark` and system dark media query) and `--color-destructive-foreground` in `apps/web/app/app.css`; updated `DecisionActions.tsx` and `DecisionDialog.tsx` (`text-destructive-foreground`); audited sibling `bg-destructive`/`text-white` usages across `apps/web/app` (no other solid destructive button affected); added `IR-01` computed WCAG contrast (`>= 4.5:1`), live OS preference, Thai label, and keyboard rejection regression in `e2e/approval-decisions.spec.ts`.
- **IR-B02 (`2cc58e1`):** Replaced pre-translated error string state in `DecisionActions.tsx` with semantic `IMessageFailure | null`, translating via `presentLocalizedFailure(..., locale)` at render time while preserving `DecisionAttempt` idempotency keys, reason, `expectedVersion`, SQL/internal error sanitization, and `403/404/409` handling (`IR-02` in `apps/web/tests/components/decisionActions.test.tsx`).
- **IR-B03 (`dfa13a0`):** Migrated all eight `DiscussionFilesPanel.tsx` error/validation surfaces (comments, working attachments, submitted revisions, submitted attachments, comment submission, attachment download, localized `MAX_COMMENT_BODY_LENGTH` validation, and localized `requests.requestId` prefix) to render-time localization without adding `locale` to network-effect dependency arrays (`IR-03` in `apps/web/tests/components/discussionFiles.test.tsx`; documented in `apps/web/I18N_INVENTORY.md`).
- **IR-B04 (`e83b3fd`):** Gated PDF export button, `handleDownloadPdf()`, and PDF retry button on `reportReady` (`criteria.query && user && current?.result && current.attempt === attempt && !current.error`) in `ReportsPage.tsx`, keeping zero-group loaded reports exportable while blocking export during loading, errors, filter switches, and out-of-range page recovery (`IR-04` in `apps/web/tests/components/reports.test.tsx`).
- **IR-N01 (`40955bb`):** Added PDF-specific `%PDF-` signature validation in `apps/web/app/api/reporting.ts` before triggering browser download, rejecting empty or mislabeled responses via `ApiFailure` (`INVALID_BINARY_RESPONSE`) with `requestId` and rechecking `AbortSignal` and `currentGeneration()` after `FileReader` completes while keeping attachment `httpBinaryDownload` independent (`IR-05` in `apps/web/tests/unit/http.test.ts`). Signature checking guards against empty/non-PDF responses and does not claim full structural PDF verification.
- **IR-N02 (this record):** Consolidated local and hosted verification, initial failure recoveries, dependency audit classification, and remaining limitations without altering historical ledger records.
- **IR-N03 (`1804151` + Issue `#102`):** Classified all 13 advisories at `e6de046` (`npm audit --json`, `npm audit --omit=dev --json`, `npm explain`). With explicit owner approval (`Yes, patch Zod and verify`), updated `zod` to `4.6.6` (`GHSA-mrhx-c7xc-m3w5`) in `apps/api`, `packages/contracts`, and `package-lock.json`, sharing `utcDateTimeSchema` across 11 contract files to preserve accepted minute/second/fractional UTC strings without rewriting (`IR-06` in `packages/contracts/tests/reporting.test.ts` and `utcDateTime.test.ts`). Production advisories dropped from `1` to `0`; the remaining `12` development-only advisories are documented and tracked in [Issue #102](https://github.com/oangsa/approval-system/issues/102).

## Consolidated verification ledger

| Evidence | Observed outcome | Artifact / URL |
| --- | --- | --- |
| Source revision | `18041516bf040e246b0fdac6518f793ec8a841e9` pushed on `feature/17-sprint-3-full-stack-pdf-reports-responsive-ui-dark-mode-i18n` | Git history `e6de046..1804151` |
| Documentation revision | Dedicated `docs(issue-17): record final remediation verification` commit immediately atop `18041516bf040e246b0fdac6518f793ec8a841e9` (zero source/test changes) | Git log following doc commit |
| Hosted verification | Passed on `18041516bf040e246b0fdac6518f793ec8a841e9`: PR Verification run `47602689806` (job `145934280288`), Push Verification run `47602685813`, and Project Automation run `47602689839` (`conclusion: success`). Prior baseline `e6de046` passed runs `47534064554` and `47534059182` | https://github.com/oangsa/approval-system/actions/runs/47602689806 · https://github.com/oangsa/approval-system/actions/runs/47602685813 |
| Local workspace & release | `npm ci` passed (`0` prod advisories, `12` dev advisories); `npm run check` passed workspace/root `typecheck`, `eslint`, **107 files / 935 tests** (`0` skipped), and API/web/contracts builds on `1804151`; `npm run test:release` passed **14 tests** (`0` skipped) | `artifacts/issue17/ir-npm-ci-patched.log`; `artifacts/issue17/ir-check.log`; `artifacts/issue17/ir-release.log` |
| PostgreSQL | Local disposable PostgreSQL 18 (`artifacts/issue17/pg-current`, `127.0.0.1:55439`, `workflow_test`, SQL data-directory verified) passed `db:test:migrate`, `test:initialization` (**1 test**), `db:test:seed`, and `RUN_BUILT_HTTP_SMOKE=1 npm run test:integration` (**31 files / 323 tests**, `0` skipped, run after API/contract/Zod freeze prior to final browser/unit test-only refinements). Hosted CI run `47602689806` passed migration, initialization, seed, and integration against isolated PostgreSQL 17 | `artifacts/issue17/ir-migrate.log`; `artifacts/issue17/ir-initialization.log`; `artifacts/issue17/ir-seed.log`; `artifacts/issue17/ir-integration.log`; CI step 16–19 |
| Docker | Local Docker Desktop Linux engine pipe unavailable locally (not claimed locally). Hosted CI run `47602689806` on `1804151` passed all three image builds: combined release image, production API image, and production web image | CI run `47602689806` steps 13–15 |
| Browser tests | Local fresh-DB Chromium `npm run test:e2e` passed **84 tests** (`0` failed, `0` skipped, `6.1m`) on `1804151` after guarded DB recreation, migration, and seed. Hosted CI run `47602689806` passed `Run browser tests` on recreated/migrated/seeded PostgreSQL 17 | `artifacts/issue17/ir-browser-migrate.log`; `artifacts/issue17/ir-browser-seed.log`; `artifacts/issue17/ir-e2e.log`; CI steps 20–24 |
| Dependency audit (`IR-N03`) | Production `npm audit --omit=dev --json`: **0 advisories** after `zod@4.6.6` (`1 -> 0`). Full `npm audit --json`: **12 dev-only advisories** (`1` critical `cross-spawn@7.0.6` under root `eslint@9.39.5`, fixed `>=7.1.1`; `1` high `ws@8.22.0` under `apps/web` dev `jsdom@25.0.1`, fixed `8.23.0`; `10` moderate across `minimatch`, `typescript-eslint`, `vitest`). Tracked in Issue `#102` | `artifacts/issue17/ir-audit-production.json`; `artifacts/issue17/ir-audit-production-patched.json`; `artifacts/issue17/ir-audit-all.json`; `artifacts/issue17/ir-audit-all-patched.json`; `artifacts/issue17/ir-dependency-task-body.md` |
| Review | Teammate `@oangsa` review on `e6de046` stands at `CHANGES_REQUESTED` (`PRR_kwDOVjb5D88AAAABccyvIw`, dark-mode rejection contrast `B01`, remediated in `2328f04`). Independent sequential `review-pr` subagent audit (`Scrutinize`, `Review-Agent`, `Code-Review`, `Thermo-Nuclear`, `Review-PR`) on `e6de046..1804151` found zero blocking code/test defects and verified `IR-B01..B04`, `IR-N01`, and `IR-N03`/Zod `4.6.6`; its two doc/traceability blockers (`BLK-01`, `BLK-02`) are resolved in this documentation update | PR #101 review `PRR_kwDOVjb5D88AAAABccyvIw`; orchestrator `review-pr` audit |
| Remaining limitations | Local Docker daemon unavailable; 12 dev-only advisories remain open in Issue `#102` (current Dockerfiles copy workspace `node_modules`, though no production runtime path invokes `cross-spawn` or `jsdom`'s `ws`); `%PDF-` prefix check is not full PDF structural parsing; exhaustive manual 192-file / assistive-tech audit is not claimed; non-blocking notes (`NB-01` E2E disabled-export assertion on search error, `NB-02` 1-frame pre-effect render window on `A -> B -> A` navigation, `NB-03`/`NB-04` test-mock and `apps/web` manifest hygiene) remain optional; final docs commit/push, hosted CI on the docs commit, PR/Issue #17 update, `@oangsa` re-review, and reviewed staged promotion (`feature -> sprint-3-staging -> dev -> main`) remain pending | External governance & release gates |

## Initial failures and recovery during 2026-12-06 remediation

- **Zod `4.6.6` minute-precision UTC compatibility (`ir-zod-contracts.log`):** Upgrading `zod` from `4.4.3` to `4.6.6` initially caused 2 existing `reporting.test.ts` assertions with minute-precision UTC instants (`HH:MMZ`) to fail default `z.iso.datetime()`. Resolved via shared `utcDateTimeSchema` (`z.union([z.iso.datetime(), z.iso.datetime({ precision: -1 })])`) across all 11 UTC contract schemas without rewriting values (`86/86` contract tests passed in `ir-contracts-patched.log`).
- **Typecheck narrowing (`ir-check-initial.log`):** Initial `npm run check` stopped in `@workflow/web` on `tests/unit/http.test.ts(865,12)` (`TS2339: Property 'dispatchEvent' does not exist on type '{}'`); narrowed `reader instanceof FileReader` (`http.test.ts:862`) and reran complete `npm run check` (`107 files / 935 tests` passed in `ir-check.log`).
- **Contrast transition sampling & transient Chromium socket buffer (`ir-e2e-initial.log`, `ir-e2e-focused-initial.log`):** Initial full browser run passed `83/84` (`ir-browser-initial-failure`): the new contrast test sampled a `150ms` `transition-colors` animation mid-transition (`2.25:1` before settling to `4.77:1` light / `6.21:1` dark vs baseline `2.89:1`). Updated the test to exercise real UI theme buttons and await finished button CSS animations. One subsequent focused run hit a transient Chromium `ERR_NO_BUFFER_SPACE` loading login assets (`ir-browser-focused-failure`); a fresh focused run passed `1/1` (`ir-e2e-focused.log`), followed by the complete fresh-DB `84/84` browser suite (`ir-e2e.log`). No assertions, contrast thresholds, or timeouts were weakened.

---

# PR #101 remaining-findings remediation — 2026-12-05

**Verified source and tests:** `3992637b954b4a14ac4357fcf710bb01d91cf784`. The following documentation-only commit records these results. **Branch:** `feature/17-sprint-3-full-stack-pdf-reports-responsive-ui-dark-mode-i18n`. This current record supersedes older evidence summaries below without rewriting their historical results.

B04–B07 and N04 are addressed with targeted frontend fixes. Wizard Boolean values and configured/shared validation follow the selected language. Persistent and asynchronous feedback retains semantic data and support IDs until render; language changes preserve entered data and operations. Administrator inline errors and summaries share the same localized projection. Report date errors associate both invalid fields, focus the start date, preserve the dialog and draft, and reject invalid criteria; native incomplete dates remain blocked. Status chips distinguish equality and inequality without changing query serialization. N05/N06 are addressed through current evidence and precise PDF-UNIT-01–03 mappings. No backend, contract, migration, authorization or business workflow changes were made.

## Environment

Windows; Node.js 24.22.1; npm 11.19.1; native PostgreSQL 18 at the verified disposable cluster `artifacts/issue17/pg-current`, loopback port 55439, database `workflow_test`; Playwright 1.60.0 / Chromium. The cluster data directory was verified by SQL before recreating only the test database. Existing migrations and synthetic seeds were applied; no development or production database was reset. PostgreSQL 17 and Docker image validation remain hosted-environment checks. Fresh `docker info` could not connect to the Docker Desktop Linux engine pipe, so no local Docker image pass is claimed.

## Dependency installation

`npm ci` passed (exit 0). Its audit report lists the existing 13 advisories (10 moderate, 2 high, 1 critical); this remediation does not establish production applicability or resolve dependency advisories. Evidence: `artifacts/issue17/pr101-round2-npm-ci.log`.

## Focused component and helper checks

The plan's focused web command, extended with `requestWizardAttachments.test.tsx`, passed 6 files / 92 tests before the final inline-error regression. The complete administrator editor suite then passed 14/14, including the new inline-field case. Shared validation/i18n focused checks passed 10/10. All these tests are included again in the final full workspace run below. Evidence: `pr101-round2-focused.log`, `pr101-round2-inline-red.log`, `pr101-round2-inline-green.log` under `artifacts/issue17/`.

## Full workspace check

`npm run check` passed (exit 0): workspace/root typecheck, ESLint, **106 test files / 900 tests**, and API/web/contracts builds. Evidence: `artifacts/issue17/pr101-round2-check.log`. The initial check stopped after successful typecheck on 15 brace-style errors in five new callbacks; callbacks were reformatted under the unchanged ESLint rules and the entire command reran successfully. Initial output is retained in `pr101-round2-check-initial.log`. After the later browser-locator-only correction, `npx tsc -p tsconfig.json --noEmit` and `npx eslint e2e/theme-i18n.spec.ts` passed; logs are `pr101-round2-browser-typecheck.log` and `pr101-round2-browser-lint.log`. Application and unit/component source remained unchanged.

## Release harness

`npm run test:release` passed **14 tests**, no skips, using Git Bash selected through PATH and fake cloud commands. No publication was performed. Evidence: `artifacts/issue17/pr101-round2-release.log`.

## Database migration, initialization and seed

`npm run db:test:migrate`, `npm run test:initialization` (**1 test**) and `npm run db:test:seed` passed on the recreated disposable database. Evidence: `pr101-round2-migrate.log`, `pr101-round2-initialization.log`, `pr101-round2-seed.log`. An initial redundant pg_ctl start failed because the cluster was already running; SQL identity verification succeeded and the existing server was reused.

## Real PostgreSQL integration

`RUN_BUILT_HTTP_SMOKE=1 npm run test:integration` (PowerShell environment assignment) passed **31 files / 323 tests**, no skipped cases, including built HTTP smoke. Evidence: `artifacts/issue17/pr101-round2-integration.log`. This run completed while frontend remediation was in progress; backend source, contracts and PostgreSQL tests remain identical to the final source revision.

## Browser regression

After a fresh guarded recreation, migration and seed of the same disposable test database, `npm run test:e2e` passed **83 Chromium tests**, no skipped cases. This includes both new report-date cases and the existing full theme/language/responsive/session/PDF suite. Evidence: `pr101-round2-browser-migrate.log`, `pr101-round2-browser-seed.log`, `pr101-round2-e2e.log`. The initial complete run passed 82/83: the new language-switch test retained English Playwright label locators after the labels correctly became Thai. Captured context showed retained dates and translated feedback. Locators now use the Thai catalog after switching, retaining value/query assertions and adding both error-association assertions. Both focused date cases passed (2/2) before the separate complete rerun; initial and focused logs are `pr101-round2-e2e-initial.log` and `pr101-round2-e2e-focused.log`. A local edit helper initially rejected CRLF text matching; normalizing its input applied the correction. These are executed browser assertions, not a claim of exhaustive manual accessibility certification.

## Review, failures and recovery

Focused RED tests reproduced the original stale feedback, missing support IDs, report error associations and ambiguous status chips. Review caught a partial-native-date regression caused by noValidate; native validation was restored and a browser regression added. A localization reviewer reported that FieldEditorCard still received raw English messages. Its turn then stopped with a usage-limit error, so that review is not represented as a completed clean review. The orchestrator reproduced the finding, shared one memoized localized message projection with inline errors and the summary, and observed RED then GREEN on the dedicated regression.

During delegated focused work, invalid/non-UUID support-ID fixtures, a missed JSX descriptor rendering, old required-message expectations, an ambiguous label selector, a long typed-input timeout and an incorrectly unwrapped helper-test schema were corrected; relevant suites reran. Earlier helper revisions lost format/type semantics; the affected helper alone was escalated from Terra/medium to Terra/high, preserving work and interfaces, then its focused checks passed. No assertion, timeout, lint rule or required test was weakened. The orchestrator inspected the final source/test diff and staged scope; supplemental agent checks do not replace independent teammate acceptance.

## Diff hygiene and delivery gates

Source, browser and documentation `git diff --check` passed. The full check reports only two intentional trailing spaces in the verbatim user prompts appended to `ai_use.md`; they are preserved under the exact-prompt recording requirement. No logs, database files, secrets or generated test outputs are committed.

At this record's authoring time, the revised commits have not yet run hosted CI. The prior baseline `e34cdc1` had successful Verification run 47511312933; that does not establish a pass on the new revision. The revised PR check and final issue evidence record must provide the actual post-push status. Independent @oangsa teammate approval, clause-level manual acceptance and reviewed feature → sprint-3-staging → dev → main promotion remain pending. No merge, self-approval or deployment is authorized by this evidence.

---

# Issue #17 Verification Ledger

## PR #101 remediation — 2026-12-05

Verified source revision: 4b653d98da6c4e66672307e2027423fe0d2b4c0b. Subsequent documentation records these results without changing application code or tests.

Implemented B01–B03 and N01/N03 from the supplied review: reset obsolete PDF state on scope changes while retaining abort/attempt guards; localize STATUS/OUTCOME, unassigned departments and filter accessibility names; generate filenames from the validated dimension/page; conditionally set Secure on HTTPS preference cookies; assert translated report values and safe PDF error content in Playwright. N02: the owner explicitly approved correcting Issue #17 Required branch metadata to the existing PR branch, and that update was made without renaming the branch or rewriting history.

| Gate | Actual result | Evidence |
| --- | --- | --- |
| npm ci | Passed; locked dependencies installed | artifacts/issue17/pr101-npm-ci.log |
| PDF lifecycle red/green | Before fix, A → B → A left the button disabled (recorded in implementation tool output). Expanded Back-navigation test now covers stale rejection during a new download and successful new completion | apps/web/tests/components/reports.test.tsx; implementation transcript |
| Focused checks | Passed: 17 report/preference unit tests, 4 API tests and 1 HTTPS writer component test | Implementation agent results; also included in complete gate below |
| npm run check | Passed: typecheck, lint, 105 files / 882 tests and all workspace builds before the browser-only mock correction | artifacts/issue17/pr101-check-final.log |
| Final typecheck / lint | Passed again after the browser-only fixture correction | artifacts/issue17/pr101-typecheck-final.log; artifacts/issue17/pr101-lint-final.log |
| npm run test:initialization | Passed: 1 test on recreated disposable database | artifacts/issue17/pr101-initialization.log |
| RUN_BUILT_HTTP_SMOKE=1 npm run test:integration | Passed: 31 files / 323 tests including built HTTP smoke | artifacts/issue17/pr101-integration.log |
| npm run test:release | Passed: 14 tests using fake cloud commands | artifacts/issue17/pr101-release-final.log |
| npm run test:e2e | Passed: 81 Chromium tests | artifacts/issue17/pr101-e2e-final.log |
| Supplemental independent agent review | Initial review found two test typing errors; both corrected. Fresh complete static review returned No findings | Review agent results in this chat |
| git diff --check | Source/test/docs checks pass except trailing spaces in verbatim user-prompt lines in ai_use.md, intentionally preserved under AGENTS.md | Staged diff review |

The first complete check stopped at TypeScript: an invalid OUTCOME test fixture and unchecked mock-call access. Replaced the fixture with a valid TYPE fallback and explicitly asserted the captured query is defined; reran the full gate successfully. Initial failure output is retained in artifacts/issue17/pr101-check.log. The first release-harness run passed 9/14 because Windows selected its WSL bash launcher and omitted the harness environment variables (PROJECT_ID was missing). Selecting Git Bash through the command-local PATH passed all 14 unchanged tests; initial output remains in artifacts/issue17/pr101-release.log. The initial full browser run passed 80/81. Its new OPS-05 mock omitted Access-Control-Expose-Headers for X-Pagination, causing the browser page client to reject pagination. A gpt-6.2-sol/high subagent corrected only the fixture after Terra/medium output had failed typecheck and then browser verification. The mock now exposes the required header and supplies a contract-valid PDF error; focused Chromium passed 1/1, then the full browser suite was rerun from fresh data. Original log: artifacts/issue17/pr101-e2e.log; preserved trace/screenshot: artifacts/issue17/pr101-browser-failure; focused log: artifacts/issue17/pr101-browser-fixture.log. No assertions, timeouts or suite inclusion were weakened.

Environment: Windows, Node.js 24/npm, existing native PostgreSQL 18 cluster under artifacts/issue17/pg-current on loopback port 55439. The runner checked the server's actual data_directory before recreating only workflow_test, then applied existing migrations and synthetic seed data. No development/production database or new migration was involved. The lockfile was unchanged. npm ci reported 13 audit advisories; dependency changes are outside this remediation.

Independent teammate approval and hosted CI on the pushed revision remain external gates. No merge, deployment, issue closure or self-approval was performed.

## Previous staging integration evidence — 2026-12-05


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
