# Issue #14 software test specification

**Version:** 1.1.0 — December 1 review follow-up; includes the owner-approved November 30 delegation idempotency amendment.

Each execution result is tied to its dated record in [verification evidence](verification.md). The source manifest describes the original implementation, and the December 1 follow-up is recorded separately. Requirements O07/O08/O15, FR/AC-044/045/049 and #13 DEL-PG-01.

| Case | Level | Acceptance | Required observation |
| --- | --- | --- | --- |
| RDB-CT-01 | Contract | 01,02,04,06,09,10 | Strict payload/projection, UTC, distinct IDs, max25, forbidden fields/filters |
| RDB-UT-01 | Domain/application | 02..07,09 | eligibility, bounds, current assignment, original-or-delegate, stale and self guards |
| RDB-API-01 | HTTP/real PG | 01,02,06,09,10 | auth, validation, pagination/CORS, safe404, replay, minimum projection |
| RDB-PG-01 | Real PG | 02,03 | reassign preserves identity/deadline, durable append-only audit, stale rollback/replay |
| RDB-PG-02 | Real PG | 04..07 | create/revoke, UTC boundary, actor/role/current assignment and future/explicit scope |
| RDB-CX-01 | Real PG concurrent | 03,07 | original/delegate, reassign/decision, future activation; enumerated successful outcomes and exact final-state/audit assertions |
| RDB-PG-03 | Real PG | 09 | mixed ordered outcomes, replay after restart/interruption/concurrent batch, no recast |
| DEL-PG-01 | Real PG existing services | 08 | valid delegation comments GET/POST/files list/download; future/expired/revoked/out-of-scope/reassigned404; independent ownership/slot survives; upload/delete not delegated |
| RDB-UI-01 | Component/browser | 11,12 | lookup/time/error/stale/revoke, selection lifecycle, partial failures/retry, keyboard/mobile/SSR privacy |
| E2E-07 | Playwright real API/PG | 02..08,11 | delegation/reassignment stale tabs, authoritative refresh, actor-bound access |
| E2E-09 | Playwright real API/PG | 09,12 | bulk confirm, actual mixed outcomes, refreshed failed-item retry |

Maps FT-044/045/049; EP-022/044/047/048/061/062/063; UT-08/10; API-08; DB-11; CX-01/05/06/10; SEC-04/05; UI-11/14/15. SLA dueAt integration with clock-owning slice remains separately attributed. No mocked DB substitutes for race/DEL evidence.

Original November 30 execution: API/unit 282/282; contracts 67/67; web 334/334; real PostgreSQL 268/268 with RUN_BUILT_HTTP_SMOKE=1 and zero skips; directly affected browser journeys 13/13. RDB-PG/CX and DEL cases are implemented in reviewerManagement.test.ts and delegationAccess.test.ts; RDB UI/state/unit and E2E map to the correspondingly named new suites. These scoped results do not complete unrelated global test IDs or SLA scheduler ownership.

## B03 regression coverage

Delegation creation HTTP tests require UUID keys and assert 201 replay plus changed-body conflict. Disposable PostgreSQL tests cover identical concurrent requests, reordered explicit task scope, replay through a new unit of work after revocation, fresh operation keys, actor isolation and rollback of grant/audit/reply before retry. DelegationsPage component tests exercise normalized original-payload recovery, a fresh key for a new intentional action and account-generation reset with late-result suppression.


## December 1 review regressions

| Case | Entry point | Required observation |
| --- | --- | --- |
| B01 formal decision | Real PostgreSQL HTTP handlers | Future, expired, revoked, out-of-scope and reassigned delegates receive 404; former direct reviewer receives 409; valid delegate records one attributed vote; denied decisions preserve workflow/vote/audit/outbox/reply state |
| B05 actual races | Independent connections with Promise.allSettled | Enumerated valid outcomes; mandatory stage-one success during future-stage correction; exact slot identities, assignment, versions, unchanged deadline, activation, votes and audit/outbox counts |
| B07 populated legacy | Real Drizzle migration runner in isolated generated database | Synthetic approved/actionable/waiting slots and historical workflow preserved, correct timestamp backfill, controlled 0018/0019 transaction failure rollback and successful retry/replay, runtime permissions and migrator ownership |

The original sequential order tests remain alongside actual concurrent coverage. B07 uses temporary copies for controlled transaction interruption and leaves the versioned migration SQL unchanged. Published baseline totals for c218c28 are available in [existing Issue #14 evidence](https://github.com/oangsa/approval-system/issues/14#issuecomment-7281396166). Follow-up local results and any unverified suites are listed in verification.md.
