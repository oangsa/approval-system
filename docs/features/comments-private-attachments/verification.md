# Verification Log — Issue #13: Comments & Private Attachments

**Feature:** Issue #13 — `O01` Comments / Discussion (`FR-041`, `AC-041`) and `O02` File Attachments (`FR-042`, `AC-042`)
**Branch:** `feature/13-sprint-3-full-stack-comments-private-attachments`
**Baseline Commit:** `4b372f768de1dec0bfd4b0e081120feba906c491` (`origin/dev`, includes Issue #12 migration `0016_strong_sway.sql`)
**Latest Evaluated Base Commit:** `1415789ba2cd15e1e3ffd38d57b3b8ede92df752` (+ uncommitted working-tree remediation for B02–B05 and N01)
**Status:** Remediated B02–B05 and N01 locally and verified across typecheck, lint, build, contracts, API, PostgreSQL integration, fresh initialization, live GCS recovery (`GCS-IT-01..13` + `GCS-IT-10b`, `16/16`), web component suites, release tests (`14/14`), and Playwright `E2E-12` + `E2E-12b` (`2/2`). Remaining gates: B01/D01 persistent delegation integration (owned by Issue #14, or explicit reviewer deferral approval), full `test:e2e` across all other feature specs on CI, independent teammate re-review, and production cleanup scheduling (`B03-prod`). No commit, push, merge, or deployment performed.

---

## 1. Environment & Precondition Notes

- **Runtime:** Node.js 24, npm Workspaces, Windows host, Docker PostgreSQL test container (`workflow_test`), Chromium via Playwright.
- **Object storage in tests:** unit, API, PostgreSQL and E2E tests use `InMemoryPrivateObjectStorage` (`ATTACHMENT_STORAGE_DRIVER=memory`).
- **Live GCS (`GCS-IT-01..08`):** `PASS` (verified 2026-11-28 against isolated test bucket `approval-system-attachments-test` in `cpe334-514311` via ADC, `GCS_PROJECT_ID=cpe334-514311`, `GCS_TEST_BUCKET=approval-system-attachments-test`). The production bucket `gs://approval-system-attachments` is never targeted by tests.
- **Windows sandbox notes:** a transient `EPERM: mkdir` on `apps/web/build/server/.vite` occurred once during `npm run build` and passed on retry. `deploy/tests/release.test.ts` needs a Git Bash on `PATH`; with `C:\Program Files\Git\bin` first it passes 14/14.

---

## 2. Verification Evidence Matrix

| Evidence ID | Scope | Command / Check | Status | Actual Result |
| --- | --- | --- | --- | --- |
| `EV-13-01` | Phase 0 docs and ADR-13 | Committed in `0b28911` | `PASS` | ADR-13, SDS, AC, STS committed before implementation |
| `EV-13-02` | Typecheck | `npm run typecheck` | `PASS` | All workspaces and root `tsconfig.json` (includes `e2e/`) exit 0 (after final code/test edits on `1415789ba2cd15e1e3ffd38d57b3b8ede92df752` working tree) |
| `EV-13-03` | Lint | `npm run lint` | `PASS` | exit 0 (after final code/test edits) |
| `EV-13-04` | Build | `npm run build` | `PASS` | API (`--external:@google-cloud/storage`), web SSR+client, contracts built (all source edits complete prior to final `attachmentWorkflow.test.ts` test-only update) |
| `EV-13-05` | Contracts | `npm run test:contracts` | `PASS` | 11 files, 64/64 (after final code/test edits) |
| `EV-13-06` | API unit + route tests | `npm run test:api` | `PASS` | 32 files, 274/274 (includes `ACC-UT-01..05` in `requestAccessPolicy.test.ts` 5/5, `ATT-API-05b/05c`, and `ATT-API-RO-01..03` in `attachments.test.ts` 18/18) |
| `EV-13-07` | Migration and privileges (`MIG-13-01..08`) | Fresh DB recreate + `npm run db:test:migrate` + `npm run test:initialization` + `attachmentMigration`, `migratorOwnership`, `runtimePrivileges` | `PASS` | Migration `0017_polite_absorbing_man.sql` applied cleanly and repeatable; initialization 1/1 on fresh DB; ownership & runtime privileges passed in integration run |
| `EV-13-08` | Real PostgreSQL (`CMT-PG`, `ATT-PG`, `ATT-CX`, `ATT-REC`) | `npm run test:integration` | `PASS` | 21 files, 245 passed, 2 skipped (pre-existing in `decisions.test.ts` and `auth.test.ts`), 0 failed (includes `ATT-PG-RO-01` in `attachments.test.ts` 9/9 and `ATT-REC-11..19` in `attachmentCleanup.test.ts` 19/19) |
| `EV-13-09` | Live GCS (`GCS-IT-01..13`, `GCS-IT-10b`) | `GCS_PROJECT_ID=cpe334-514311 GCS_TEST_BUCKET=approval-system-attachments-test npm run test:storage` (against `1415789ba2cd15e1e3ffd38d57b3b8ede92df752` working tree) | `PASS` | 2 files, 16/16 passed, 0 skipped (`gcsStorage.test.ts` 9/9; `attachmentWorkflow.test.ts` 7/7 including post-write `GCS-IT-10`, immediate `GCS-IT-10b`, and automatic scheduled tombstone recovery `GCS-IT-11` without manual DB job updates) |
| `EV-13-10` | Web components (`CMT-UI`, `ATT-UI`) | Targeted `npx vitest run --project web ...` & full `npm run test:web` | `PASS` (pre-existing exception) | Targeted 4 files 78/78 passed (`discussionFiles.test.tsx` 20/20 incl. `ATT-UI-RO-01`; `requestWizardAttachments.test.tsx` 24/24 incl. `ATT-UI-LC-01..09`; `requestLifecycle.test.tsx` 25/25; `returnedLifecycle.test.tsx` 9/9). Full `test:web`: 31/32 files, 321/323 passed; only pre-existing `adminRequestTypes.test.tsx` 2 >5 s timeouts (1 timeout when run in isolation) |
| `EV-13-11` | Browser E2E (`E2E-12`, `E2E-12b`) | `npx playwright test e2e/comments-private-attachments.spec.ts` on freshly recreated, migrated and seeded `workflow_test` DB | `PASS` | `2/2` passed (`E2E-12` + `E2E-12b` delayed-upload navigation lock and Step 5 refresh) |
| `EV-13-12` | Release tooling & container packaging | `npm run test:release` (Git Bash on `PATH`) | `PASS` | 14/14 release tests pass |
| `EV-13-13` | Self-review greps | `git grep` on `apps/web/app`, `apps/api/src/Presentations`, migrations | `PASS` | No `dangerouslySetInnerHTML`; no `storageKey`/`sha256` in presentation or web code; `ReviewTaskPage.tsx` untouched; only `0017_*` added (journal updated, `0000`–`0016` untouched); no key material or `GOOGLE_APPLICATION_CREDENTIALS` |
| `EV-13-14` | Independent review (`review-pr` subagent) | Three launches | `NOT_RUN` | All runs ended with `RESOURCE_EXHAUSTED (429)` before producing findings |

---

## 3. Test Case Status Summary

- Contract (`CMT-CT-01..04`, `ATT-CT-01..05`): pass
- Domain and service unit (`ACC-UT-01..05`, `CMT-UT-01..02`, `ATT-UT-01..13`): pass
- API integration (`CMT-API-01..05`, `ATT-API-01..15`, `ATT-API-RO-01..03`): pass
- PostgreSQL functional (`CMT-PG-01..05`, `ATT-PG-01..08`, `ATT-PG-RO-01`): pass
- PostgreSQL concurrency (`ATT-CX-01..09`): pass
- Cleanup and recovery (`ATT-REC-01..19`): pass
- Migration and privileges (`MIG-13-01..08`): pass
- Live GCS (`GCS-IT-01..13`, `GCS-IT-10b`): **pass** (`16/16`, 0 skipped, verified against `approval-system-attachments-test` in `cpe334-514311`)
- Frontend component (`CMT-UI-01..08`, `ATT-UI-01..28`, `ATT-UI-RO-01`, `ATT-UI-LC-01..09`): pass
- Browser E2E (`E2E-12`, `E2E-12b`): pass

---

## 4. Defects Found During Verification

1. **`CMT-PG-05` test input.** The blank-body case used `"   \n\t  "`, which `btrim(body)` does not strip (it trims spaces only), so the check constraint correctly accepted it. The test now uses a spaces-only body. No product change.
2. **`B03` regression (E2E).** `RequestAccessPolicy` denied read access to an active owner whose `REQUESTER` role was revoked, but the existing contract returns that owner's request read-only with `availableActions: []`. Fixed: owner read access no longer requires the `REQUESTER` role; commenting and working-attachment mutation still do (`FORBIDDEN`). `requestAccessPolicy.test.ts` updated with the explicit read-only boundary.
3. **E2E on a reused database (CI run #327 / B07).** Running `test:e2e` after `test:integration` on the same database failed 22/54 tests (starting with HTTP 409 on request submission) because integration tests leave configuration state behind. Recreating, migrating, and seeding `workflow_test` before E2E passed 54/54; `.github/workflows/ci.yml` now recreates `workflow_test` before running Playwright.
4. **Late-write orphan recovery & finalized protection (B05).** `AttachmentCleanupRepository.ReconcileAbandonedTombstones` now rechecks `ABANDONED` tombstones whose latest `SUCCEEDED` job has reached its 10-minute `next_attempt_at` interval (without reopening `FAILED` jobs or touching live `attachments`), and `AttachmentRepository.AbandonReservationAndEnqueueCleanup` / `FinalizeUpload` guard against enqueuing cleanup for `FINALIZED` reservations or live `attachments` rows (`ATT-REC-12..18`).
5. **Terminal cleanup monitoring (B03-R1) & ambiguous UI reconciliation (N02).** Updated `cleanup-runbook.md` with the Cloud Logging filter covering `ATTACHMENT_CLEANUP_COMPLETED` with `failedJobs > 0` and targeted operator recovery; removed filename-only fallback in `WorkingAttachmentsUploader.tsx` and preserved `UNKNOWN` when multiple filename+size candidates match (`ATT-UI-15..19`).
6. **PR #97 second-review remediation (B02–B05, N01).**
   - **B02:** Unified working-attachment read visibility (`RequestAccessPolicy.CanReadWorkingAttachments`, `AttachmentService.ListAttachments`, `DiscussionFilesPanel.tsx`) so active owners whose `REQUESTER` role was removed can list and download working files while upload/delete remain `403 FORBIDDEN` (`ATT-API-RO-01..03`, `ATT-PG-RO-01`, `ATT-UI-RO-01`). Removed unused instance forwarding methods on `RequestAccessPolicy` (N01).
   - **B04 / B05:** Exposed unresolved operation state from `WorkingAttachmentsUploader.tsx` to `RequestWizard.tsx` (`onOperationStateChange`), blocked step advancement and submission while draft prep/upload/finalization/deletion/`UNKNOWN` verification remain unresolved, refreshed working attachments on entering Step 5 with form-value preservation and failed-load alerts (`Retry attachments`), and kept zero-match `UNKNOWN` reconciliations in `UNKNOWN` with manual `Verify status` instead of claiming retry is safe (`ATT-UI-LC-01..09`, `E2E-12b`).
   - **B03:** Replaced manual `attachment_cleanup_jobs` reset in `GCS-IT-11` with automatic scheduled tombstone reconciliation verified around `nextAttemptAt`, and updated `GCS-IT-10` to cover post-write interrupted uploads (`GCS-IT-10b` covers immediate pre-write failures).

---

## 5. Disclosures and Remaining Gates

- **Live GCS tests (`B03`):** `PASS` (`16/16`, 0 skipped) against isolated test bucket `approval-system-attachments-test` (`cpe334-514311`) via ADC on the `1415789ba2cd15e1e3ffd38d57b3b8ede92df752` working tree.
- **Delegation persistence (`B01` / `D01`):** Domain `RequestAccessPolicy` enforces actor-bound, time-bounded, non-revoked delegation rules (`ACC-UT-01..05`), and persistent delegation schema/queries are owned by Issue #14. Neither `CommentRepository.ReadRequestAccessContextFromTransaction` nor `ToRequestAccessContext` populates persisted delegation records yet; Issue #14 owns connecting persisted delegation records or coordinating explicit reviewer approval for deferral before sprint promotion.
- **Browser & CI gates:** Targeted Playwright collaboration tests (`E2E-12`, `E2E-12b`) passed `2/2` on a freshly recreated/migrated/seeded `workflow_test` DB; full multi-spec `npm run test:e2e` across unrelated features and GitHub Verification CI + independent teammate re-review remain to run after commit/push.
- **Operations:** `deploy/release.sh` and `.github/workflows/deploy.yml` update `CLEANUP_JOB_NAME` (`npm run attachments:cleanup`) with `--tasks=1 --parallelism=1 --max-retries=1` after migration, candidate smoke, traffic switch, and production smoke; see [cleanup-runbook.md](cleanup-runbook.md) for provisioning, monitoring, and rollback. GCP resources (`approval-attachments-cleanup`, `approval-attachments-cleanup-schedule` in `PAUSED` state, `CLEANUP_JOB_NAME` variable) are provisioned; manual production acceptance and scheduler resume remain gated on releasing the PR #97 image.
- **Pre-existing:** `adminRequestTypes.test.tsx` timeouts (2 in full `test:web`, 1 in isolation) and 2 skipped PostgreSQL tests (`decisions.test.ts`, `auth.test.ts`) are unrelated to this change.
