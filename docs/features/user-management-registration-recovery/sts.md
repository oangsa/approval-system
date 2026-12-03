# Issue #16 software test specification

Version 1.1.0. Version 1.0.0 was prepared before implementation; this revision adds the verified migration case and ETag convention. Tests use synthetic local data only. No reproduction of vulnerabilities or crafted bypass payloads.

| Case | Entry point | Observation |
| --- | --- | --- |
| UM-CT-01 | Shared schemas and HTTP descriptors | Frozen strict payloads, safe projections, ETag optimistic versions, generic recovery error and CORS |
| UM-PG-01 | Real HTTP plus PostgreSQL | Registration, default roles, null department, duplicate normalized email, draft then trusted assignment and submission |
| UM-PG-02 | Administrator services/HTTP | Role/activation/department changes, stale writes, private-data boundaries and redacted audit |
| UM-CX-01 | Independent database connections | Exactly one proof consumption, serialized last-admin changes, no partial password/session/audit state |
| UM-PG-03 | Recovery and grant HTTP | Current-password checks, old-code invalidation, short expiry, accepted secret-null replay and independently verified reissue |
| UM-MIG-01 | Populated synthetic legacy database | Migration 0020 preserves legacy rows, initializes versions, creates empty proof storage and rolls back/retries atomically |
| UM-UI-01 | Actual public/settings/admin pages | Busy/errors, one-time acknowledgment, account-switch clearing and no raw-secret persistence |
| E2E-10 | Chromium with real API/DB | Signup, administrator assignment, recovery, password/session invalidation and safe assisted handoff |

Traceability includes FT-046/053/054, EP-001/007..022, API-08, DB-07/12, CX-14, SEC-03/06/07/14, UI-01/20 and E2E-10. Secret issuance is asserted without screenshots, tracing or raw-proof logging.

## PR #99 required-change regressions

B01 verifies durable attestation/reason and grant metadata with audit actor/target/time, raw-secret exclusion, accepted replay without extra audit and grant/audit/version rollback after a synthetic interruption. B02 verifies 409 CONFLICT on duplicate creation/renaming, exactly one winner in concurrent creation/rename, immutable losing IDs/versions and audit counts, plus populated-legacy migration refusal, unchanged rows and explicit synthetic correction/retry. B03 verifies Administrator-only user resource reads while auth/me and current-department-member reads remain available. Existing authorization and concurrency assertions remain intact; only colliding synthetic department fixture names change to satisfy the newly enforced invariant.

B04–B06 follow-up: owned mocked transport cases verify all three account cookie paths wait for an existing refresh, use its current token, finish before a later login, reject superseded queued work, release the turn before a single refresh/retry, and remain live after HTTP, transport, body or malformed-response errors. No exploit or vulnerability reproduction is used. B05 shared OpenAPI and real HTTP/PostgreSQL cases assert Location, unchanged DTO fields and ETags for both creations. B06 schema cases cover single/both allowed field orders and reject invalid/repeated fields; real PostgreSQL cases verify OR text matches, all AND filters, no duplicate user/count when both fields match, and stable pages. E2E-10 selects Email or display name through the actual admin user-search UI.
