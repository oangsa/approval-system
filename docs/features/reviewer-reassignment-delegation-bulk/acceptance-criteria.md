# Issue #14 numbered acceptance criteria

**Version:** 1.0.0 — Issue #14 implementation record; API additive amendment v1.0.2.

Implemented and locally verified against the source manifest; independent teammate review and promotion remain pending. See [actual evidence](verification.md). Maps to frozen AC-044/045/049 and supporting Issue #13 AC.

- RDB-AC-01: Admin-only routing search matches frozen allowlists, default overdue rule, accurate pagination and minimal DTO; nonadmin denied and private detail remains denied.
- RDB-AC-02: Admin reassigns only undecided WAITING/ACTIONABLE current-cycle slots to active eligible nonrequester replacement; preserves slot/dueAt, increments version, durable reason/old/new actor audit, replay stable.
- RDB-AC-03: Reassignment/vote and reassignment/activation serialize, stale versions have no partial effects, former reviewer/delegates lose authority, other valid entitlements survive.
- RDB-AC-04: Original eligible reviewer creates bounded UTC delegation, scopes own eligible assignments, rejects self/requester/disabled/foreign scopes; no extra slot.
- RDB-AC-05: Omitted task scope covers eligible future assignments; explicit scope does not. Future/expired/revoked/out-of-scope/superseded grants fail closed at transaction time. Overlapping grants do not hide valid authority.
- RDB-AC-06: Own delegation search has truthful scoped count/status; owner/Admin versioned revoke audits and safely closes authority; unrelated caller cannot revoke/discover.
- RDB-AC-07: Original/delegate first valid committed vote wins through same decision engine; loser409, one vote, actual actor and acting-for evidence retained.
- RDB-AC-08: Both existing access-context paths consume persisted actor-bound eligibility and existing RequestAccessPolicy. DEL-PG-01 covers comments GET/POST and permitted submitted attachment list/download, all invalid grant states404, no delegated upload/delete, no admin/historical privilege expansion.
- RDB-AC-09: Bulk validates 1..25 distinct tasks and returns ordered independent success/failure, durable same-key replay/restart recovery, changed-key-body409 and no duplicate vote.
- RDB-AC-10: Reviewer candidate endpoint exposes only approved minimal actor-scoped candidates; server mutation/use revalidates eligibility; admin directory remains restricted.
- RDB-AC-11: UI implements accessible delegation/revoke and admin reassign forms, loading/empty/error/stale states, Bangkok/UTC conversion, responsive layout and client-only sensitive data.
- RDB-AC-12: Bulk approval UI limits eligible selection, confirms count, shows partial outcomes and refreshed retry; no misleading global success or obsolete selection across query/account changes.
