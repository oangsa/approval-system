# Issue #14 API/UI/data contract

**Version:** 1.0.0 — Issue #14 implementation record; API additive amendment v1.0.2.

Authority: frozen API §§3.5, 6.5, 6.5.1, 6.7; UI §§10.4, 11.1, 11.6. Shared definitions in packages/contracts.

## Existing endpoint implementations

POST /api/v1/admin/approval-tasks/search returns direct AdminApprovalTaskSummary[] plus X-Pagination; empty filters default to overdue ACTIONABLE slots in active PENDING cycles. Allowlist exactly API §6.5.1; WAITING never overdue. No private titles/body/owners/files/comments.
POST /api/v1/approval-tasks/:id/reassign requires Admin, Idempotency-Key UUID and {reviewerId,reason,expectedVersion}; 200 ApprovalTask. WAITING/ACTIONABLE undecided slots only; invalid candidate 422 ASSIGNMENT_NOT_ELIGIBLE, stale 409 APPROVAL_TASK_STALE.
POST /api/v1/delegations accepts {delegateUserId,startsAt,endsAt,scope:{taskIds?}}; 201 DelegationDTO. endsAt > startsAt and endsAt > now; startsAt may be past for an immediately active grant. Both timestamps UTC. Explicit scopes distinct/nonempty; omitted scope.taskIds dynamically includes eligible future assignments (owner decision 2026-11-30). DTO scope.taskIds=[] denotes dynamic scope. Status derives from revocation and server time.
POST /api/v1/delegations/search returns own grantor/recipient scope only, direct DTO[] plus X-Pagination. Allowlisted status, startsAt, endsAt filters; startsAt/endsAt sort and stable id tiebreaker. Admin cannot browse all grants merely by role.
POST /api/v1/delegations/:id/revoke accepts {expectedVersion}; owner/Admin, 200 DelegationDTO; stale version 409 APPROVAL_TASK_STALE, forbidden caller safely NOT_FOUND. Audited, effective immediately.
POST /api/v1/approval-tasks/bulk-decisions accepts {items:[{taskId,decision,reason?,expectedVersion}]} plus Idempotency-Key UUID. 1..25 distinct UUID tasks. 200 BulkDecisionResult ordered {taskId,ok,result? ,error?}, succeeded/failed. Item errors use {statusCode,code,message}. Duplicate IDs 422 VALIDATION_ERROR; changed key payload 409 IDEMPOTENCY_CONFLICT. UI exposes APPROVE only; shared API retains documented decision enum.

## Owner-approved additive amendment, 2026-11-30

POST /api/v1/delegations/eligible-reviewers/search: active eligible Reviewer only. Standard bounded search envelope, scope:{taskIds?}, optional displayName searchTerm; displayName asc/desc. Return only {id,displayName}[] plus X-Pagination. Scope is actor-derived own eligible original-reviewer slots, never client-supplied grantor/department/permission. Candidates are active Reviewers other than caller, excluding requester conflicts in affected current scope. Future slot eligibility is rechecked on use. Administrator /reviewers/eligible/search remains administrator-only. This explicitly approved amendment resolves lookup-table-guideline §5; update API/UI/test authority together.

## UI mapping

/delegations lists own grant/recipient records, creates with candidate picker and Bangkok-to-UTC inputs, dynamic or selected actionable own-task scope; confirms revoke. Explains original/delegate first valid vote wins. /reviews selects only current actionable eligible rows, maximum25, confirmation, ordered item failures and explicit new-action retry after refresh; ambiguous network failures reuse original key. Query/account changes clear obsolete selection. /admin/escalations uses routing summaries only, deadline-preserving reassignment, refreshes same query, safe conflict recovery. Never reads private request to populate Admin dialog.

## B03 retry amendment — owner approved 2026-11-30

POST /api/v1/delegations now requires Idempotency-Key: <UUID>. Existing body and 201 DelegationDTO are retained. Missing/invalid header is 422 VALIDATION_ERROR. Actor + POST /api/v1/delegations + normalized key identifies an operation. Equal semantic body replays the accepted DTO, changed body yields 409 IDEMPOTENCY_CONFLICT. Reviewer UUID, UTC instants and sorted explicit task IDs define semantic equality. Current actor authorization precedes replay. The UI retains the original normalized payload and key across ambiguous recovery and discards operations on account changes.
