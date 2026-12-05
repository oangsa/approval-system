# Verification Log — Issue #13: Comments & Private Attachments

**Feature:** Issue #13 — `O01` Comments / Discussion (`FR-041`, `AC-041`) and `O02` File Attachments (`FR-042`, `AC-042`)
**Branch:** `feature/13-sprint-3-full-stack-comments-private-attachments`
**Baseline Commit:** `4b372f768de1dec0bfd4b0e081120feba906c491` (`origin/dev`, includes Issue #12 migration `0016_strong_sway.sql`)
**Latest Evaluated Base Commit:** `b4a6e133b84b784b7f31846276d6835c30858d06` (+ uncommitted working-tree remediation for B06, B07, B08, D02, and N01–N03)
**Issue #14 integration follow-up (2026-11-30):** Persisted `DEL-PG-01` is now implemented and locally verified in both access-context paths; full real-PostgreSQL suite passes 268/268 with zero skips. See [source/environment/results and remaining review gates](../reviewer-reassignment-delegation-bulk/verification.md). PR #97 approval says LGTM after a named deferral request; it is not quoted as an explicit named D01 approval. No new deferral is needed for the completed local integration; it must accompany reviewed staging-to-dev promotion.

**Historical PR #97 status:** Latest committed GitHub Verification CI run (`#46235685780` on `b4a6e13`) passed across typecheck, lint, web component tests, API/unit tests, contract tests, build, release tests, production API/web image builds, DB migration/init/seed, real PostgreSQL integration tests, and full Playwright E2E. Local working-tree remediation for B06 (strict multipart field allowlist/cardinality + `ATT-API-07a..07e`), B07 (accurate delegation coverage split), B08 (ambiguous upload classification for `5xx`/`408` and malformed `2xx`), D02 + N02 (conservative `UNKNOWN` reconciliation + canonical filename normalization + `ATT-UI-LC-10..14`), and N01–N03 (AC/SDS/STS/API defaults/verification sync) verified locally across `typecheck`, `lint`, `build`, `test:contracts` (`64/64`), `test:api` (`279/279`), targeted attachment/discussion web tests (`49/49`), and full `test:web -- --maxWorkers=2 --testTimeout=15000` (`328/328`; default `npm run test:web` hit `5000ms` timeouts in unrelated `adminRequestTypes.test.tsx`). Live GCS recovery (`GCS-IT-01..13` + `GCS-IT-10b`, `16/16`, 0 skipped) was verified locally against `approval-system-attachments-test` (`cpe334-514311`). Remaining gates: B01/D01 persisted delegation integration (`DEL-PG-01`, owned by Issue #14, or explicit reviewer approval to defer to Issue #14 as a mandatory gate before `sprint-3-staging -> dev`), CI rerun after committing working-tree remediation, independent teammate re-review, and production cleanup acceptance/scheduler activation (`B03-prod`). No commit, push, merge, or deployment performed.

---

## 1. Environment & Precondition Notes

- **Runtime:** Node.js 24, npm Workspaces, Windows host, Docker PostgreSQL test container (`workflow_test`), Chromium via Playwright.
- **Object storage in tests:** unit, API, PostgreSQL and E2E tests use `InMemoryPrivateObjectStorage` (`ATTACHMENT_STORAGE_DRIVER=memory`).
- **Live GCS (`GCS-IT-01..13`, `GCS-IT-10b`):** `PASS` (verified 2026-11-28 against isolated test bucket `approval-system-attachments-test` in `cpe334-514311` via ADC, `GCS_PROJECT_ID=cpe334-514311`, `GCS_TEST_BUCKET=approval-system-attachments-test`). The production bucket `gs://approval-system-attachments` is never targeted by tests.
- **Windows sandbox notes:** a transient `EPERM: mkdir` on `apps/web/build/server/.vite` occurred once during `npm run build` and passed on retry. `deploy/tests/release.test.ts` needs a Git Bash on `PATH`; with `C:\Program Files\Git\bin` first it passes 14/14.

---

## 2. Verification Evidence Matrix

| Evidence ID | Scope | Command / Check | Status | Actual Result |
| --- | --- | --- | --- | --- |
| `EV-13-01` | Phase 0 docs and ADR-13 | Committed in `0b28911` | `PASS` | ADR-13, SDS, AC, STS committed before implementation |
| `EV-13-02` | Typecheck | `npm run typecheck` | `PASS` | All workspaces and root `tsconfig.json` (includes `e2e/`) exit 0 (re-verified on `b4a6e13` working tree after B08/D02/N02 edits on retry after transient Windows `EPERM` on `.react-router` mkdir; also passed in CI `#46235685780`) |
| `EV-13-03` | Lint | `npm run lint` | `PASS` | exit 0 (re-verified on `b4a6e13` working tree after B08/D02/N02 edits; also passed in CI `#46235685780`) |
| `EV-13-04` | Build | `npm run build` | `PASS` | API (`--external:@google-cloud/storage`), web SSR+client, contracts built cleanly (re-verified on `b4a6e13` working tree after B08/D02/N02 edits; also passed in CI `#46235685780`) |
| `EV-13-05` | Contracts | `npm run test:contracts` | `PASS` | 11 files, 64/64 (re-verified on `b4a6e13` working tree; also passed in CI `#46235685780`) |
| `EV-13-06` | API unit + route tests | `npm run test:api` | `PASS` | 32 files, 279/279 (re-verified on `b4a6e13` working tree; includes `ACC-UT-01..05` in `requestAccessPolicy.test.ts` 5/5, `ATT-API-05b/05c`, `ATT-API-07a..07e`, and `ATT-API-RO-01..03` in `attachments.test.ts` 23/23) |
| `EV-13-07` | Migration and privileges (`MIG-13-01..08`) | Fresh DB recreate + `npm run db:test:migrate` + `npm run test:initialization` + `attachmentMigration`, `migratorOwnership`, `runtimePrivileges` | `PASS` | Migration `0017_polite_absorbing_man.sql` unchanged (`0000`–`0017` inventory verified); applied cleanly and passed in CI `#46235685780` |
| `EV-13-08` | Real PostgreSQL (`CMT-PG`, `ATT-PG`, `ATT-CX`, `ATT-REC`) | `npm run test:integration` | `PASS` (delegation deferred) | Passed in CI `#46235685780` on `b4a6e13` (21 files, 245 passed, 2 pre-existing skips in `decisions.test.ts` and `auth.test.ts`). `CMT-PG-01` covers owner + current `ACTIONABLE`/`WAITING` reviewers only; persisted delegation (`DEL-PG-01`) is blocked pending Issue #14 / D01 |
| `EV-13-09` | Live GCS (`GCS-IT-01..13`, `GCS-IT-10b`) | `GCS_PROJECT_ID=cpe334-514311 GCS_TEST_BUCKET=approval-system-attachments-test npm run test:storage` (local ADC run) | `PASS` (local ADC) | 2 files, 16/16 passed, 0 skipped (`gcsStorage.test.ts` 9/9; `attachmentWorkflow.test.ts` 7/7) executed locally on `1415789ba2cd15e1e3ffd38d57b3b8ede92df752` working tree; not executed in ordinary GitHub CI |
| `EV-13-10` | Web components (`CMT-UI`, `ATT-UI`, `ATT-UI-LC`) | `npm run test:web -- tests/components/requestWizardAttachments.test.tsx tests/components/discussionFiles.test.tsx` & `npm run test:web -- --maxWorkers=2 --testTimeout=15000` | `PASS` | Targeted attachment/discussion run: 2 files, 49/49 passed (`requestWizardAttachments.test.tsx` 29/29 including `ATT-UI-LC-10..14`; `discussionFiles.test.tsx` 20/20). Full suite with `--maxWorkers=2 --testTimeout=15000`: 32 files, 328/328 passed (default `npm run test:web` passed 31/32 files, 326/328 tests, with 2 unrelated `5000ms` timeouts in `tests/components/adminRequestTypes.test.tsx` under Windows JSDOM load) |
| `EV-13-11` | Browser E2E (`E2E-12`, `E2E-12b`, full suite) | Full Playwright suite in CI `#46235685780` on freshly recreated, migrated and seeded `workflow_test` DB | `PASS` | Full browser test job passed in CI `#46235685780` on `b4a6e13` (including `E2E-12`, `E2E-12b`, and `request-list-detail.spec.ts`) |
| `EV-13-12` | Release tooling & container packaging | `npm run test:release` + production API/web image builds in CI `#46235685780` | `PASS` | Release tests (14/14) and production API/web image builds passed in CI `#46235685780` on `b4a6e13` (no `deploy/` files modified in B06/B07/B08/D02/N01–N03 working tree) |
| `EV-13-13` | Self-review greps | `git grep` on `apps/web/app`, `apps/api/src/Presentations`, migrations | `PASS` | No `dangerouslySetInnerHTML`; no `storageKey`/`sha256` in presentation or web code; `ReviewTaskPage.tsx` untouched; only `0017_*` added (`0000`–`0016` untouched); no key material or `GOOGLE_APPLICATION_CREDENTIALS` |
| `EV-13-14` | GitHub Verification CI (committed revision) | Workflow run `#46235685780` on `b4a6e13` | `PASS` | All ordinary CI jobs passed (typecheck, lint, contracts, API, web, build, release, image builds, DB migrate/init/seed, PostgreSQL integration, full Playwright E2E); rerun required after committing B06/B07/B08/D02/N01–N03 |

---

## 3. Test Case Status Summary

- Contract (`CMT-CT-01..04`, `ATT-CT-01..05`): pass
- Domain and service unit (`ACC-UT-01..05`, `CMT-UT-01..02`, `ATT-UT-01..13`): pass (`ACC-UT-01..05` cover actor-bound domain delegation policy only)
- API integration (`CMT-API-01..05`, `ATT-API-01..15`, `ATT-API-05b/05c`, `ATT-API-07a..07e`, `ATT-API-RO-01..03`): pass
- PostgreSQL functional (`CMT-PG-01..05`, `ATT-PG-01..08`, `ATT-PG-RO-01`): pass (`CMT-PG-01` covers owner and current `ACTIONABLE`/`WAITING` reviewers only)
- Persisted delegation integration (`DEL-PG-01`): **pass locally in Issue #14**; mandatory integrated review before dev, see follow-up above.
- PostgreSQL concurrency (`ATT-CX-01..09`): pass
- Cleanup and recovery (`ATT-REC-01..19`): pass
- Migration and privileges (`MIG-13-01..08`): pass
- Live GCS (`GCS-IT-01..13`, `GCS-IT-10b`): **pass** (`16/16`, 0 skipped, verified against `approval-system-attachments-test` in `cpe334-514311`)
- Frontend component (`CMT-UI-01..08`, `ATT-UI-01..28`, `ATT-UI-RO-01`, `ATT-UI-LC-01..14`): pass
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
7. **PR #97 merge-readiness remediation (B06, B07, N01–N03).**
   - **B06:** Enforced strict multipart key allowlist (`file`, `workingRevisionId`) and field cardinality (`file === 1`, `workingRevisionId <= 1`) in `AttachmentRoutes.ts` before invoking `AttachmentService.UploadAttachment()`, returning `422 VALIDATION_ERROR` with zero DB/reservation/storage side effects while preserving `400 BAD_REQUEST` for malformed multipart syntax; added `ATT-API-07a..07e` in `apps/api/tests/integration/attachments.test.ts` (23/23 passed).
   - **B07:** Removed the inaccurate persisted-delegation claim from `CMT-PG-01` in `sts.md`, added explicit `DEL-PG-01` (`Blocked (Issue #14)`) for persisted delegation comments/attachments, and aligned `acceptance-criteria.md`, `verification.md`, `docs/specs/test.md`, and `docs/specs/traceability.md`.
   - **N01–N03:** Synchronized `verification.md` with GitHub Verification CI `#46235685780` on `b4a6e13` and local working-tree results; aligned `CMT-AC-04` and `CMT-API-05` in `acceptance-criteria.md`/`sts.md` with the established safe `404 NOT_FOUND` response for malformed UUID path parameters; documented the compatible 5-format attachment media-type default (`PDF/PNG/JPEG/WEBP/TXT`) in `docs/specs/api-specs.md` §10 with cross-references to `sds.md` and `ADR-13`.

8. **PR #97 third-review remediation (B08, D02, N02).**
   - **B08:** Updated `uploadAttachment` in `apps/web/app/api/requests.ts` so `xhr.status >= 500 || xhr.status === 408` and malformed `2xx` responses failing `attachmentSchema` (`kind: "malformed"`) set `ambiguousCommit: true`, while definite `4xx` rejections (`400`, `401`, `403`, `404`, `409`, `413`, `415`, `422`) keep `ambiguousCommit: false`.
   - **D02 + N02:** Added `normalizeAttachmentFileNameForComparison` in `apps/web/app/modules/requests/WorkingAttachmentsUploader.tsx` mirroring backend `SanitizeAttachmentFileName` and updated `reconcileUnknownUpload` to always refresh the authoritative server attachment list while keeping `UNKNOWN` conservative (never auto-confirming by filename+size; retaining `Verify status` and `Dismiss` without `Retry`; `Next` blocked until dismissed). Updated `ATT-UI-06`, `ATT-UI-15`, `ATT-UI-LC-03`/`ATT-UI-LC-04` and added `ATT-UI-LC-10..14` in `apps/web/tests/components/requestWizardAttachments.test.tsx`, plus aligned `sds.md`, `acceptance-criteria.md`, `sts.md`, `docs/specs/test.md`, `docs/specs/traceability.md`, and `verification.md`.

---

## 5. Disclosures and Remaining Gates

- **Live GCS tests (`B03` / `EV-13-09`):** `PASS` (`16/16`, 0 skipped) executed locally against isolated test bucket `approval-system-attachments-test` (`cpe334-514311`) via ADC on `1415789ba2cd15e1e3ffd38d57b3b8ede92df752` working tree. Ordinary GitHub CI does not run live GCP storage tests.
- **Delegation persistence (`B01` / `B07` / `D01`):** Domain `RequestAccessPolicy` enforces actor-bound, time-bounded, non-revoked delegation rules (`ACC-UT-01..05`, Pass). Issue #14 now supplies persisted actor-bound delegation eligibility through both `CommentRepository.ReadRequestAccessContextFromTransaction` and the detail-derived `ToRequestAccessContext` callers. `DEL-PG-01` passes locally; [Issue #14 evidence](../reviewer-reassignment-delegation-bulk/verification.md) records actual results and historical D01 wording without inventing approval. Integration/independent review remains mandatory before dev.
- **Browser & CI gates:** GitHub Verification CI run `#46235685780` passed all jobs on `b4a6e13`. After committing B06/B07/B08/D02/N01–N03 and updating the PR #97 description, CI rerun (including full `test:web`, `test:integration`, and Playwright E2E) and independent teammate re-review remain required.
- **Operations:** `deploy/release.sh` and `.github/workflows/deploy.yml` update `CLEANUP_JOB_NAME` (`npm run attachments:cleanup`) with `--tasks=1 --parallelism=1 --max-retries=1` after migration, candidate smoke, traffic switch, and production smoke; see [cleanup-runbook.md](cleanup-runbook.md) for provisioning, monitoring, and rollback. GCP resources (`approval-attachments-cleanup`, `approval-attachments-cleanup-schedule` in `PAUSED` state, `CLEANUP_JOB_NAME` variable) are provisioned; manual production acceptance and scheduler resume remain gated on releasing the PR #97 image.
- **Pre-existing / environment notes:** 2 skipped PostgreSQL tests (`decisions.test.ts`, `auth.test.ts`) are pre-existing and unrelated. `npm run test:release` requires Git Bash outside the Windows sandbox (passed 14/14 in CI `#46235685780`; no `deploy/` files were modified in this remediation).
