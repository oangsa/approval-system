# Issue #16 numbered acceptance criteria

Version 1.0.0, prepared before implementation.

1. UM-AC-01 Registration normalizes unique email, strictly accepts the frozen body, returns Requester-only/null-department and one-time random recovery codes.
2. UM-AC-02 Registration allows draft creation while submission still requires an active administrator-assigned primary department.
3. UM-AC-03 Administrators can search/read/create/edit users and replace approved roles/active trusted department with optimistic concurrency; ordinary users cannot manage peers.
4. UM-AC-04 Department code/name uniqueness and optimistic name/active updates preserve historical request data and reviewer slots.
5. UM-AC-05 Last-active-Admin protection and current identity checks remain true under concurrent changes. Role/activation/password changes invalidate old credentials.
6. UM-AC-06 Recovery proofs persist only as hashes, consume once and reset passwords/session state atomically, including races and rollback.
7. UM-AC-07 Password change and code regeneration require current-password verification; regeneration replaces the old code set.
8. UM-AC-08 Independently verified assisted grants are short-lived, hashed, audited with retained verification attestation/reason, single-use and idempotent with secret-redacted replay.
9. UM-AC-09 Public unknown/invalid/expired/used proofs produce the same safe error and rate limits apply without leaking account membership.
10. UM-AC-10 Public/authenticated/admin UI routes implement busy, validation, stale and error states, one-time secret acknowledgment and generation isolation.
11. UM-AC-11 Secret material is absent from read DTOs, SSR, logs, browser storage, test artifacts and administrative audit.
12. UM-AC-12 Applicable typecheck/lint/build, unit/API/contracts, disposable PostgreSQL and real-browser journeys have actual results recorded before handoff.
