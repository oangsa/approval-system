# Issue #14 software test specification

**Version:** 1.0.0 — Issue #14 implementation record; API additive amendment v1.0.2.

Executed locally, passing in the final recorded runs. See [verification evidence](verification.md) and source manifest. Requirements O07/O08/O15, FR/AC-044/045/049 and #13 DEL-PG-01.

| Case | Level | Acceptance | Required observation |
| --- | --- | --- | --- |
| RDB-CT-01 | Contract | 01,02,04,06,09,10 | Strict payload/projection, UTC, distinct IDs, max25, forbidden fields/filters |
| RDB-UT-01 | Domain/application | 02..07,09 | eligibility, bounds, current assignment, original-or-delegate, stale and self guards |
| RDB-API-01 | HTTP/real PG | 01,02,06,09,10 | auth, validation, pagination/CORS, safe404, replay, minimum projection |
| RDB-PG-01 | Real PG | 02,03 | reassign preserves identity/deadline, durable append-only audit, stale rollback/replay |
| RDB-PG-02 | Real PG | 04..07 | create/revoke, UTC boundary, actor/role/current assignment and future/explicit scope |
| RDB-CX-01 | Real PG concurrent | 03,07 | original/delegate, reassign/decision, future activation; one coherent outcome |
| RDB-PG-03 | Real PG | 09 | mixed ordered outcomes, replay after restart/interruption/concurrent batch, no recast |
| DEL-PG-01 | Real PG existing services | 08 | valid delegation comments GET/POST/files list/download; future/expired/revoked/out-of-scope/reassigned404; independent ownership/slot survives; upload/delete not delegated |
| RDB-UI-01 | Component/browser | 11,12 | lookup/time/error/stale/revoke, selection lifecycle, partial failures/retry, keyboard/mobile/SSR privacy |
| E2E-07 | Playwright real API/PG | 02..08,11 | delegation/reassignment stale tabs, authoritative refresh, actor-bound access |
| E2E-09 | Playwright real API/PG | 09,12 | bulk confirm, actual mixed outcomes, refreshed failed-item retry |

Maps FT-044/045/049; EP-022/044/047/048/061/062/063; UT-08/10; API-08; DB-11; CX-01/05/06/10; SEC-04/05; UI-11/14/15. SLA dueAt integration with clock-owning slice remains separately attributed. No mocked DB substitutes for race/DEL evidence.

Execution: API/unit 282/282; contracts 67/67; web 334/334; real PostgreSQL 268/268 with RUN_BUILT_HTTP_SMOKE=1 and zero skips; directly affected browser journeys 13/13. RDB-PG/CX and DEL cases are implemented in reviewerManagement.test.ts and delegationAccess.test.ts; RDB UI/state/unit and E2E map to the correspondingly named new suites. These scoped results do not complete unrelated global test IDs or SLA scheduler ownership.

## B03 regression coverage

Delegation creation HTTP tests require UUID keys and assert 201 replay plus changed-body conflict. Disposable PostgreSQL tests cover identical concurrent requests, reordered explicit task scope, replay through a new unit of work after revocation, fresh operation keys, actor isolation and rollback of grant/audit/reply before retry. DelegationsPage component tests exercise normalized original-payload recovery, a fresh key for a new intentional action and account-generation reset with late-result suppression.
