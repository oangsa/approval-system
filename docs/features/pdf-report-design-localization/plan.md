# Issue #17 Implementation Plan

**Status:** T1–T4 and the available Sprint 3 consumer integration are implemented. Fresh local workspace, real-PostgreSQL, initialization, release-harness and browser gates passed; see [verification.md](verification.md). Independent teammate review, CI and reviewed promotion remain external gates.
**Branch:** `feature/17-sprint-3-full-stack-pdf-reports-responsive-ui-dark-mode-i18n`
**Scope:** `R17` (`FR-040`), `O21` (`FR-050`), `O24` (`FR-051`), `O25` (`FR-052`) under `D17-01`–`D17-04`. Business capabilities owned by `#14–#16` are reused from staging; their localization and responsive consumer integration are covered by Issue #17.

---

## 1. Execution Packets

| Packet | Scope | Dependencies | Deliverable & Verification Target |
| --- | --- | --- | --- |
| `T1` | Feature specifications (`sds.md`, `api-contract.md`, `data-contract.md`, `ui-contract.md`, `acceptance-criteria.md`, `sts.md`, `dod.md`, `plan.md`, `verification.md`) and planned entries in `docs/specs/test.md` and `docs/specs/traceability.md`. | Frozen specs + existing Sprint 2/3 baseline | All contracts reviewed and saved under `docs/` without claiming passes. |
| `T2` | Backend PDF export (`pdfkit` + bundled `Noto Sans Thai` font asset, `IReportPdfRenderer` port, `ReportPdfRenderer`, `ReportingService.ExportPdf`, `POST /api/v1/reports/requests/pdf`, OpenAPI, CORS preflight, runtime font packaging). | `T1` | `CT-01`, `PDF-UNIT-01..03`, `BIN-01..09`, `EP-075`, `API-07`, `API-10`, `SEC-10`, `FT-050` backend PostgreSQL checks. |
| `T3` | SSR cookie preferences (`workflow_theme`, `workflow_lang`), `root.tsx` SSR loader + flash-free system theme script, `PreferencesProvider`, typed `en`/`th` dictionary (`satisfies Record<keyof typeof en, string>`), API error-code mapper, `Asia/Bangkok` instant formatting vs calendar-only `YYYY-MM-DD`, Header & `/settings` & public switchers. | `T1` | `PREF-01`, `I18N-01..05`, `UI-03`, `UI-04`, `SEC-14`. |
| `T4` | Reports `Download current page as PDF` button + Blob download/abort/error handling, shared `StatusBadge` (light/dark + Lucide icons), full-app localization wiring, responsive `AppShell`/cards/forms/dialogs across `390/820/1440px`, keyboard focus & `prefers-reduced-motion: reduce`, account-switch/logout isolation. | `T2`, `T3` | `UI-02`, `UI-16`, `UI-19..21`, `UI-23`, `UI-24`, `FT-040`, `FT-051`, `FT-052`. |
| `T5` | Full integrated Playwright E2E (`E2E-12..15`, `OPS-05`, `OPS-06`), full workspace regression (`npm run check`, `test:integration`, `test:e2e`), truthful `verification.md`, independent PR review, and staged promotion workflow. | `T2`, `T3`, `T4` | `I17-AC11`, `I17-AC12` and release evidence. |

---

## 2. Forward & Reverse Traceability

| Issue #17 AC | Canonical FR / AC / Rules | Implementation Packets | Verification IDs |
| --- | --- | --- | --- |
| `I17-AC01` | `FR-050`, `AC-050`, `EP-075`, `D17-01`, `D17-03` | `T2` | `PDF-UNIT-01..03`, `BIN-01..06`, `EP-075`, `API-07`, `API-10`, `CT-01` |
| `I17-AC02` | `FR-050`, `AC-050`, `BR-068`, `BR-069`, `D17-01`, `D17-03` | `T2` | `BIN-07..09`, `FT-050`, `SEC-10`, `PDF-UNIT-01`, `E2E-12` |
| `I17-AC03` | `FR-050`, `AC-050`, `BR-073`, `UI-AC-08`, `D17-01` | `T4` | `UI-19`, `UI-20`, `FT-050`, `E2E-12`, `E2E-15` |
| `I17-AC04` | `FR-051`, `AC-051`, `UI-01`, `UI-AC-11`, `D17-02` | `T3` | `PREF-01`, `FT-051`, `UI-03`, `E2E-14`, `OPS-05` |
| `I17-AC05` | `FR-052`, `AC-052`, `UI-09`, `UI-AC-12`, `D17-02`, `D17-04` | `T3`, `T4` | `PREF-01`, `I18N-01`, `I18N-03`, `I18N-05`, `FT-052`, `UI-04`, `E2E-14`, `OPS-05` |
| `I17-AC06` | `FR-052`, `AC-052`, `BR-070`, `D17-04` | `T2`, `T3`, `T4` | `I18N-02`, `I18N-04`, `PDF-UNIT-02`, `PDF-UNIT-03`, `FT-052`, `UI-04`, `UI-24`, `OPS-05` |
| `I17-AC07` | `FR-040`, `FR-051`, `AC-040`, `AC-051`, `BR-071`, `UI-10`, `UI-AC-07`, `UI-AC-20` | `T3`, `T4` | `UI-02`, `UI-24`, `FT-051`, `OPS-05` |
| `I17-AC08` | `FR-040`, `AC-040`, `UI-02`, `UI-07`, `UI-AC-07`, `UI-AC-17` | `T4` | `FT-040`, `UI-16`, `UI-23`, `E2E-13` |
| `I17-AC09` | `FR-040`, `AC-040`, `BR-071`, `UI-11`, `UI-AC-07`, `UI-AC-20` | `T4` | `FT-040`, `UI-21`, `OPS-06`, `E2E-13` |
| `I17-AC10` | `FR-040`, `AC-040`, `BR-072`, `BR-073`, `UI-AC-05`, `UI-AC-10`, `SEC-14` | `T3`, `T4` | `SEC-14`, `PREF-01`, `UI-20`, `E2E-15` |
| `I17-AC11` | `NFR-007`, `NFR-010`, `test.md` §8 | `T5` | Full `npm run check`, `test:integration`, `test:e2e` |
| `I17-AC12` | Root `AGENTS.md` | `T5` | Independent teammate review & staged promotion |

## Continuation handoff — 2026-12-03

Recovered backend commit `6ba0c1e` and preserved the uncommitted Wave 1 frontend. Completed the existing-screen localization consumers, shared semantic badges and controls, desktop collapse, browser scenarios, and packaging verification. The actual branch remains the existing feature branch above; it was not renamed or rebased to the shorter planning example. No new commit, push, PR change, merge, or deployment is authorized by this record.

The supplied original plan’s T2/T3/T4/T5/T6/T7/T8 numbering is more granular than this repository’s five execution packets. Treat the scope and acceptance criteria as authoritative, rather than inferring extra business scope from a packet number. Test results are tied to the working tree, not falsely attributed to the old backend-only HEAD. Future integration of #14–#16 must reuse these foundations after their owning changes are available.


## Authorized continuation — 2026-12-04

The user explicitly authorized continuing Issue #17, coordinating subagents, committing feature by feature and pushing completed work. This supersedes the previous handoff's lack of commit/push authorization for this continuation only. Completed work is on the existing feature branch; no branch rename, rebase, merge, deployment or review approval was performed. The current commands, outcomes, failed attempts and remaining acceptance gates are recorded in [verification.md](verification.md).


## Authorized staging integration — 2026-12-05

The user authorized continuing the supplied Issue #17 plan, pulling latest Sprint 3 staging, resolving conflicts, committing and pushing the existing feature branch. Origin's actual branch is sprint-3-staging, fetched at 49aa61f. Existing Issue #17 work at 82972d0 is preserved. The merge incorporates delivered #14–#16 business features and requires their consumers to reuse Issue #17 localization, theme, responsive and safe-error foundations; implementing additional business scope remains excluded.

Checkpoint: merge resolved and committed as bab7b80. Both parents’ behavior and documentation are preserved; bounded static merge review returned no findings. Real-PostgreSQL regression passed 31 files / 323 tests including built HTTP smoke on disposable port 55439. New screen localization is in progress and unstaged. Next: finish account and workflow consumer integration, run fresh workspace/browser gates, review changes, commit coherently, push the feature branch. The prior December 4 results do not establish passes on this merged revision. Independent teammate review and reviewed promotion remain external gates.

Implementation handoff: the initial Terra/medium agent completed merge resolution and 37 focused tests, but declined the account packet as beyond reliable execution capacity. Account localization was reassigned to gpt-6.2-sol/high with no account edits lost. A separate Terra/medium workflow localization packet had two focused runs with 75 passes and two failures (timezone/preference test compatibility, then catalog-key collisions); its last corrections were unverified. That affected packet was reassigned to gpt-6.2-sol/high for completion and relevant acceptance checks. These were implementation-quality/capacity escalations; no permission or environment blocker was bypassed.

Verification checkpoint — 2026-12-05: incoming screen integration is complete and reviewed. The merge is committed as bab7b80; localization source and related tests are staged, with the final reassignment timezone label and two browser-spec corrections still unstaged. A complete workspace run passed 104 files / 879 tests and all builds before that final display correction. Real-PG (31 files / 323 tests), release harness (14 tests) and fresh initialization (1 test) passed. Initial browser run passed 77/80; corrected header/delegation scenarios passed, then the SLA scenario passed after replacing its obsolete raw-enum display assertion. Deadline component tests passed 40/40. Current complete workspace rerun writes artifacts/issue17/dec05-check-verified.log. Next: finish that run; run artifacts/issue17/verify-browser-dec05.ps1 for the final 80-case browser suite; inspect representative screenshots; stage final source fixes and commit; run artifacts/issue17/finalize-verification-dec05.mjs with the source SHA, review/commit evidence, push the existing feature branch and confirm remote SHA/clean tree. Latest staging remains 49aa61f and is already an ancestor of HEAD. Docker CLI exists but its Linux daemon is unavailable. Independent teammate acceptance and CI image checks remain external gates.

Final local checkpoint — 2026-12-05: verified source b83e893a5db133bae071e51f1c528d3984a08ff3. All intended merge and localization work is complete; final results are in verification.md. Delivery uses the existing feature branch, with scoped source and evidence commits. Independent teammate acceptance, CI image checks and reviewed branch promotion remain pending.


PR #101 remediation checkpoint — 2026-12-05: T01–T04 address PDF scope reset, localized report values/filter names, deterministic validated-query filenames, HTTPS preference cookies and targeted browser assertions. Before the lifecycle fix, the A→B→A regression failed because the button stayed disabled; after the fix focused web tests passed 17/17, API integration 4/4, and HTTPS cookie writer 1/1. STS mappings updated. N02 branch metadata was corrected by the orchestrator after owner confirmation. Next: complete full workspace, PostgreSQL and browser verification, review and authorized delivery; see verification ledger for final results.

PR #101 verification checkpoint — 2026-12-05: source/test fixes committed through 4b653d9. Full workspace passed 105 files / 882 tests and all builds; PostgreSQL passed 323 tests with built HTTP smoke; initialization passed 1; release harness passed 14 after selecting Git Bash instead of the WSL launcher. Full browser initially passed 80/81; the new mock hid X-Pagination from browser JavaScript. A gpt-6.2-sol/high subagent corrected only that fixture after Terra/medium test-output misses; focused Chromium passed, and final typecheck/lint passed. The complete 81-case browser rerun is active in artifacts/issue17/pr101-e2e-final.log. Next: collect its result; use artifacts/issue17/pr101-record-verification.mjs only after confirming every recorded result; inspect/commit evidence and push the existing branch, then confirm remote SHA and hosted CI. No merge or deployment authorized.
Final PR #101 remediation checkpoint — 2026-12-05: all bounded fixes and regression tests are complete; verified source 4b653d98da6c4e66672307e2027423fe0d2b4c0b. Full workspace (105 files / 882 tests), PostgreSQL (323 tests), initialization (1), release harness (14) and Chromium (81) passed; fresh supplemental review found no remaining defects. N02 owner-approved issue metadata is corrected. Next: commit this evidence and push the existing feature branch, then confirm remote SHA and CI status. Independent teammate approval and reviewed promotion remain pending.


## Authorized PR #101 remaining-findings remediation — 2026-12-05

User authorized executing the attached full merge-readiness review plan, then committing and pushing. Baseline: clean feature branch at e34cdc142687787bfa61a513ba93725c8daac37f. Packet 1: B04/B05/B07 structured localization, Thai wizard values/validation, discovery support IDs and regression tests. Packet 2: B06 report-filter accessibility, report-specific B05 and N04 operator chips with component/browser tests. Packet 3: N05/N06 precise test mappings and current evidence in STS, test/traceability, verification, AI record, PR and issue. Preserve PDF authorization, report query semantics, preferences architecture and database schema.

Checkpoint: initial implementation delegated to Terra/medium agents with disjoint ownership; orchestrator owns evidence, integrated verification, scoped commits and push. STS/test/traceability targets recorded; implementation and regression reproduction in progress. Next: collect focused RED/GREEN evidence, review combined changes, run fresh npm/check/release/PostgreSQL/browser gates, record outcomes and deliver scoped commits. Independent teammate approval and reviewed branch promotion remain separate gates.


Remediation progress: report RED tests reproduced missing date associations and indistinguishable status operators; focused report/query tests passed 14/14. Review caught a new noValidate regression for partial native dates; native validation was restored and a browser case added (execution pending). npm ci passed with the existing 13 advisory report; release harness passed 14/14 with Git Bash, fresh migrated database initialization passed 1/1, and full PostgreSQL integration passed 31 files / 323 tests including built HTTP smoke on the verified disposable port 55439 cluster. A redundant pg_ctl start failed because the cluster was already running; SQL verified its exact data directory before the test database reset.

Localization/admin source and focused regressions remain in progress. Administrator feedback was split into a separate Terra/medium assignment. Shared validation helper revisions still lost actionable custom-regex meaning and left raw type names in Thai; after two quality misses that helper alone was reassigned to Terra/high with stable signatures, preserved work and dedicated unit tests. This is a bounded reasoning-quality escalation, not a permission bypass. Next: finish focused localization/admin/helper checks, review combined diff, run npm run check and full browser suite, synchronize current verification/PR/issue evidence, then stage scoped commits and push the existing feature branch. No commit/push has occurred in this continuation yet.


Continuation checkpoint: combined focused component regression passed 6 files / 92 tests. Localization review reported one remaining defect: FieldEditorCard received raw issue messages even though the editor summary translated them. The reviewer then stopped on a reported usage limit; this was not a completed clean review. The user explicitly requested continuation. Orchestrator is reproducing and fixing that bounded message-projection defect, then will run full check/browser gates, finalize evidence, commit scoped changes and push.


Final verification progress: inline administrator field-error regression reproduced the review finding and passed after sharing one memoized localized projection with the summary. Full npm run check now passed 106 files / 900 tests plus typecheck, lint and all builds. Initial brace-style errors were corrected under unchanged rules; final source/staged whitespace checks pass. Complete Chromium run is active via artifacts/issue17/round2-browser.ps1, with output in pr101-round2-e2e.log after guarded test-database reset/migration/seed. Next: collect browser outcome, commit localization then reports, record evidence with source SHA, commit docs, push and confirm remote/CI.


Delivery checkpoint: source commits 68ba22f (localized semantic feedback and validation) and 3992637 (report filter accessibility/operator presentation) created after staged review. First complete browser run passed 82/83; its only failure retained English test locators after a successful Thai language switch. Corrected locator assertions preserve values/query counts and verify both associations. Both focused date cases passed 2/2; final root typecheck and browser-spec lint passed. A fresh complete browser rerun is active in pr101-round2-e2e.log. Next: collect result, run round2-evidence.mjs with source SHA 3992637b954b4a14ac4357fcf710bb01d91cf784, review/commit docs, push existing feature branch and observe revised CI.


Final local remediation checkpoint: verified source/tests 3992637b954b4a14ac4357fcf710bb01d91cf784. B04–B07/N04 corrections and N05/N06 documentation synchronization are complete. npm ci, full workspace (106 files / 900 tests plus types/lint/builds), release (14), initialization (1), PostgreSQL (323), and Chromium (83) passed. Both review-discovered defects were corrected with regressions. See verification.md for failures and review limitations. Next: commit the reviewed evidence, push the existing feature branch, confirm remote SHA, update PR/Issue #17 and observe revised hosted CI. Independent teammate review and staged promotion remain pending.
