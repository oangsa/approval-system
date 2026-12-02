# Issue #16 UI, API and data contract

Version 1.0.0, prepared before implementation. Authority is frozen specifications, API, UI and test specifications plus Issue #16. O09/O26/O27 map to FR-046/053/054 and AC-046/053/054.

Public registration accepts only email/password/displayName and returns 201 {user,recoveryCodes}. Email is normalized, role is Requester only and department is null. Login and auth/me retain existing UserSummary. No automatic retry of an ambiguous registration. New passwords use an implementation default of 12-128 characters. Existing login password acceptance is unchanged.

Public recovery endpoints are POST /api/v1/auth/recovery/password {email,recoveryCode,newPassword} and /auth/recovery/admin-grants/redeem {email,oneTimeCode,newPassword}. Unknown, expired, consumed or invalid proof returns 400 RECOVERY_CREDENTIAL_INVALID. Success is 200 MessageResponse. Public registration and recovery are rate-limited using the established bounded source/identifier throttle. Raw codes never enter persistent client state, logs, audit JSON or persisted responses.

Authenticated POST /auth/password/change accepts currentPassword/newPassword, verifies the current password, changes its hash and revokes sessions atomically. POST /auth/recovery/codes/regenerate accepts currentPassword and returns new codes once, invalidating the old set. Codes use ten independently generated 128-bit secrets, stored only as hashes. Assisted grants use 256-bit random secrets, default expiry 15 minutes, and are issued only after independent off-system claimant verification.

Administrator users endpoints are POST /users, POST /users/search, GET/PATCH /users/:id, PUT /users/:id/roles and /department. Department endpoints are POST /departments, POST /departments/search and GET/PATCH /departments/:id. Mutations use frozen field allowlists and required expectedVersion. Department code is stable and unique. Active department assignment changes only trusted current membership. Historical request snapshots stay immutable. Last-active-administrator removal/disabling is transactionally rejected.

Administrator POST /admin/users/:id/recovery-grants accepts verificationAttestation/reason/expectedVersion and a UUID Idempotency-Key. Initial 201 returns grantId/expiresAt/oneTimeCode. Accepted replay returns the same grantId/expiry with oneTimeCode null, before stale-version checks. A changed semantic request under that key returns IDEMPOTENCY_CONFLICT. A deliberate verified reissue replaces outstanding grants using a new key and the latest account version, without adding a revoke endpoint.

Open contract decision before admin UI integration
The frozen read UserSummary and DepartmentSummary omit version although admin mutations require expectedVersion. Owner clarification has been requested for admin-only versioned DTOs versus a response version header. Login, registration and auth/me summaries remain unchanged. This gap does not authorize silently amending frozen read contracts.

The UI provides /auth/register, /auth/recover, /auth/assisted-reset, account password/recovery settings, /admin/users and /admin/departments. Forms are accessible, client-loaded for authenticated data, generation-scoped and explicit about stale/error states. One-time code displays require save acknowledgment and deliberate copy/print, clear on dismissal/unmount/account changes, and do not appear in SSR. Screenshots/traces never retain issued secrets.
