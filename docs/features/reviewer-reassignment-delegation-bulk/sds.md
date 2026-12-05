# Issue #14 — Reviewer reassignment, delegation and bulk approval

**Version:** 1.1.0 — December 1 review follow-up; includes the owner-approved November 30 delegation idempotency amendment.

Status: implemented; baseline c218c28 passed hosted Verification. The December 1 review requests additional tests and documentation, and acceptance remains pending. Owner @oangsa; independent reviewer @kittipichcha. Features O07/O08/O15, FR/AC-044/045/049. Existing Node.js 24/npm/React Router SSR/Elysia/Drizzle architecture applies.

## Boundaries

Reuse DecisionService, RequestAccessPolicy and existing comments/private attachments. Presentation validates shared Zod contracts; Application orchestrates through Domain ports; Infrastructure implements SQL/locking. No administrator private-request access. No new comment/file service. SLA scheduling and deadline computation remain O12/O13 ownership; this slice preserves established dueAt and exposes the frozen admin routing projection.

## Transaction design

CurrentActor locks authoritative account/role state. Workflow mutations use request, cycle, ordered stages, ordered slots locks, then delegation rows. Reassignment and decisions share this ordering. Delegation revocation locks its own row; authority reads hold FOR SHARE on matching delegation records until their transaction completes. Bounds are evaluated after any lock waits using current application time, startsAt <= now < endsAt. No expiry snapshot from client.

Reassignment changes the existing slot reviewer/version and assignment timestamps, retains dueAt, records old/new reviewer/reason/actor/cycle/revision in append-only assignment/audit records and stores accepted idempotency response in the same transaction. Replacing the grantor invalidates delegation authority immediately. Persisted assignment history establishes former direct-reviewer authority for APPROVAL_TASK_STALE. Historical grant existence alone cannot establish former delegate eligibility; absent current authority and proven former direct assignment, decisions return NOT_FOUND.

Delegations store original reviewer, delegate, UTC interval, optional explicit slot IDs, revocation/version and audit evidence. Multiple grants are evaluated by actor and slot; one invalid grant does not mask another valid entitlement. Explicit scopes must contain distinct nonempty eligible own slots. Owner decision 2026-11-30: omitted taskIds means all otherwise eligible current and future original-reviewer assignments during the interval. Empty taskIds in the DTO represents this dynamic scope; explicitly empty create arrays are invalid. Future assignments never bypass requester/self/disabled/grantor restrictions. Original reviewer retains authority. Delegation creates no slot and never permits delegated onward grants.

Decision persistence records actual actor and acting-for/delegation context. Single and bulk decisions use the same guard/transition/save engine. Each bulk item commits independently. A durable batch identity binds actor/key to canonical ordered payload; per-item outcome and successful decision/idempotency record commit together. Durable failed outcomes prevent retries from changing accepted batch results. Interrupted batches resume missing outcomes; same completed batch returns original results. A new retry action uses a new batch key and authoritative refreshed versions.

## UI

Existing Approval System queue/dialog/collection/lookup patterns and Maintenance Tracking System composition only. Neutral semantic tokens, Tailwind, shadcn base primitives and Lucide. /delegations, existing /reviews bulk approval, /admin/escalations routing-only list and reassignment dialog. Client-only authenticated data, no business SSR payload. Native datetime-local inputs explicitly display Bangkok time and submit UTC. Required accessible states, keyboard focus, mobile cards, cancellation/account-generation isolation and reduced motion.

## Review/promotion

Feature branch feature/14-reviewer-reassignment-delegation-bulk targets sprint-3-staging. Independent teammate review precedes integration; reviewed dev promotion then release-reviewed main. DEL-PG-01 must pass before dev. No approval here authorizes git commits, pushes or deployment.

## B03 durable creation response

The existing assignment_idempotency_records table stores delegation responses under the POST /api/v1/delegations scope, distinct from slot-ID reassignment scopes. Its actor/scope/key primary key, immutable-history trigger and JSONB response already support the new response variant, so no database migration is required. A transaction advisory lock serializes the identity before reading a reply or validating a new grant. Creation writes the grant, configuration audit and accepted response in the same transaction. Replay parses the stored DelegationDTO after current Reviewer authorization and before mutable eligibility/time checks.


## December 1 verification boundary

Synthetic PostgreSQL HTTP tests cover formal decision allow/deny behavior and unchanged workflow state after denied requests. Actual independent-connection races enumerate valid assignment/vote outcomes and require successful first-stage activation, correct versions/deadlines and exact audit/outbox cardinality. Populated legacy migration tests run in a new generated database using the real migrator and copies of the existing 0018/0019 SQL. They verify data preservation, timestamp backfill, transactional failure rollback/retry and the existing runtime/migrator grant scripts.

The owner-approved B03 amendment requires a UUID Idempotency-Key on delegation creation. Existing body and 201 DelegationDTO remain the contracts. Actor/operation/key serialization, semantic body hashing and atomic grant/audit/accepted-response persistence apply. The browser creation path has an exact POST preflight allowance under the existing trusted-origin policy.

Baseline hosted CI is attributable only to c218c28. Follow-up results and remaining external gates are dated in [verification](verification.md). The historical D01 approval-record question remains unresolved. No retrospective approval is inferred.
