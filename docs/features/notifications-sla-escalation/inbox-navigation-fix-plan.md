# PR #100 inbox navigation remediation

Approved objective: fix the supplied December 4 review B01 (inbox pagination overriding pending navigation), NB01 (stale delivery gates), and NB02 (latest review reference). User requested execution. Plan `pr100-inbox-navigation`, revision 1, prepared by planning agent and accepted by orchestrator.

Baseline: `471f0c98a17ba1ed5adeb106b243f88f9d2c2f23`, initially clean. The attachment reviews `7a99160`, which is absent locally. Do not imply that its newer escalation implementation or hosted checks exist on this checkout.

1. Implement controlled real-data-router INBOX-NAV-01–05 regressions in notification components: unread final-page link with pending loader and mark-read; pending navigation during refresh; submission during refresh; cancelled navigation returning to idle pagination recovery; successful departure and session changes with stale results. Reproduce navigation interference before product edits.
2. Add required `navigationPending` prop to NotificationsPage, pass real `useNavigation().state !== "idle"` from NotificationsRoute, and guard automatic correction while pending. Preserve existing query/loading checks; re-evaluate on idle. Update direct component test consumers. No escalation/backend/contract/migration changes.
3. Synchronize feature acceptance criteria, UI contract, STS, DoD, verification, LF-normalized source manifest, and append-only Issue #15 AI assistance record. Latest review: https://github.com/oangsa/approval-system/pull/100#pullrequestreview-6185810606. Separate local checks, final-revision hosted CI, teammate approval, and deployment/scheduler gates.
4. Run focused notification/bell tests, typecheck, lint, complete application suites, build, release tests, isolated PostgreSQL integration, and browser checks. Preserve failures and actual limits. Orchestrator owns broad verification and final review.

Implementation scope: NotificationsPage.tsx, notifications route, notification component tests, feature documentation and manifest, ai_use.md. No dependencies, commits, push, external review request, merge, or deployment authorized.

Subsequent owner authorization: “commit push ” authorizes scoped commits and pushing this remediation to the existing feature branch. Merge, deployment and external review requests remain outside this authorization.

Checkpoint: implementation, five regression tests, traceability and review-reference corrections complete. Baseline regression: four failed / one passed; after correction all five pass. Full web 410/410, API 323/323, contracts 70/70, release 14/14, PostgreSQL 314/314, typecheck, lint and build passed. Independent bounded agent review found no actionable defects. Manifest verifies 100 entries. Detailed commands, failures, recovery and evidence are in verification.md.

The initial implementation agent at Terra/medium delivered passing behavior but failed lint with 24 brace-style errors. A fresh implementation agent at Terra/high corrected formatting, preserving verified behavior; parent normalized resulting indentation/whitespace and verified final file lint. No further escalation was needed.

Changed files: NotificationsPage.tsx, notifications route, notifications.test.tsx, feature acceptance criteria, UI contract, STS, DoD, verification record, source manifest, this plan and append-only ai_use.md. Browser verification passed 62/62, zero skips. Final source whitespace checks passed; the full diff reports only the required verbatim prompt's trailing space in ai_use.md. Local work is complete with no code blocker. The task-created loopback PostgreSQL cluster at `artifacts/issue15-inbox-postgres`, port 55435, is stopped after verification. Next external gates: final-revision hosted CI, teammate approval and release verification. No publication authorized or performed.
