# API Contract — Issue #15: Notifications, SLA & Admin Escalation

**Status:** Implemented & aligned with `@workflow/contracts`\
**Authorities:** [API Specs](../../specs/api-specs.md) (`v1.0.1` §§2.3–2.6, 3.1, 4, 5.5, 5.8, 6.5.1, 6.7, 6.8, 6.9, 6.10) and [Filter & Search Guideline](../../specs/generics/filter-search-guideline.md)

All routes under `/api/v1` require Bearer JWT authentication, verify active account/session status, return `Cache-Control: no-store`, and attach `X-Request-Id`. Internal route `POST /internal/jobs/sla-process` is mounted **outside `/api/v1`** and requires machine OIDC authentication (Approved Decision **B03**).

---

## 1. Endpoints Overview

| Method | Full Path | Auth / Audience | Success | Key Headers |
| --- | --- | --- | --- | --- |
| `POST` | `/api/v1/notifications/search` | Authenticated user (own inbox only) | `200 Notification[]` | `Cache-Control: no-store`, `X-Pagination`, `X-Request-Id` |
| `PATCH` | `/api/v1/notifications/:id/read` | Authenticated recipient only | `200 Notification` | `Cache-Control: no-store`, `X-Request-Id` |
| `POST` | `/api/v1/notifications/mark-all-read` | Authenticated user (own inbox only) | `200 { updatedCount: number }` | `Cache-Control: no-store`, `X-Request-Id` |
| `GET` | `/api/v1/dashboard` | Authenticated user | `200 DashboardDTO` (adds `unreadNotifications`) | `Cache-Control: no-store`, `X-Request-Id` |
| `POST` | `/internal/jobs/sla-process` | Machine OIDC only (Cloud Scheduler SA) | `200 { processedCount, reminderCount, escalationCount }` | `Cache-Control: no-store`, `X-Request-Id` |
| `POST` | `/api/v1/admin/approval-tasks/search` | Administrator only (PR #98 / B04) | `200 AdminApprovalTaskSummary[]` | `Cache-Control: no-store`, `X-Pagination`, `X-Request-Id` |

---

## 2. Shared Contract Schemas (`@workflow/contracts`)

### 2.1 `Notification` (`notificationSchema`)

```ts
export const notificationKindSchema = z.enum([
    "TASK_ASSIGNED",
    "TASK_REASSIGNED",
    "REQUEST_APPROVED",
    "REQUEST_REJECTED",
    "REQUEST_RETURNED",
    "REQUEST_WITHDRAWN",
    "TASK_OVERDUE_REMINDER",
    "TASK_ESCALATED",
]);

export const notificationSchema = z.strictObject({
    id: z.uuid(),
    kind: notificationKindSchema,
    title: z.string(),
    message: z.string(),
    requestId: z.uuid().optional(),
    taskId: z.uuid().optional(),
    createdAt: z.iso.datetime(),
    readAt: z.iso.datetime().nullable(),
});
```

- `requestId` and `taskId` are omitted when `null` in persistence.
- `recipientId` and `logicalEventKey` are internal storage/deduplication fields and MUST NEVER appear on wire responses.

---

## 3. Route Contracts

### 3.1 `POST /api/v1/notifications/search`

- **Audience:** Any active authenticated user (`REQUESTER`, `REVIEWER`, `ADMINISTRATOR`). Always scoped strictly to `recipient_id = actor.account.id`.
- **Request Body (`notificationSearchSchema`, `z.strictObject`):**
  - `pageNumber`: integer `1..10000`, default `1`.
  - `pageSize`: integer `1..100`, default `20`.
  - `search`: array of allowlisted predicates (`max(10)`, default `[]`) per **Approved Decision B05**:
    - `{ name: "readAt", condition: "ISNULL" | "ISNOTNULL" }` (no `value` field)
    - `{ name: "createdAt", condition: "GREATER" | "LESSER" | "GREATEROREQUAL" | "LESSEROREQUAL", value: UTCDateTime }`
    - `{ name: "kind", condition: "EQUAL", value: NotificationKind }`
  - `orderBy`: `"createdAt desc"` (default) or `"createdAt asc"`. SQL always appends `, id asc` as deterministic tiebreaker.
  - `searchTerm` and unknown fields (`recipientId`, `logicalEventKey`, `title`, SQL expressions, extra keys) are **rejected** with `422 VALIDATION_ERROR`.
- **Response (`200 OK`):**
  - Direct JSON array `Notification[]` (empty array `[]` when no matches).
  - Header `X-Pagination`: `{ currentPage, pageSize, totalPages, totalCount, hasPrevious, hasNext }` matching `paginationSchema`.
  - Header `Cache-Control: no-store`.
- **CORS:** Preflight permits `POST`; `Access-Control-Expose-Headers` includes `X-Pagination, X-Request-Id`.

### 3.2 `PATCH /api/v1/notifications/:id/read`

- **Audience:** Authenticated recipient of notification `:id`.
- **Path Parameter:** `:id` UUID. Malformed UUID or non-existent / foreign-recipient notification returns indistinguishable `404 NOT_FOUND` (`BR-072`, `SEC-10`).
- **Request Body:** Empty or whitespace-only body, or the strict empty JSON object `{}`. Unexpected keys, arrays and scalar values return `422 VALIDATION_ERROR`; malformed nonempty JSON returns `400 BAD_REQUEST` before any mutation.
- **Behavior:** Idempotent update `UPDATE notifications SET read_at = COALESCE(read_at, now()) WHERE id = :id AND recipient_id = :actorId`. Repeated calls on an already-read notification return `200 OK` with the original `readAt` timestamp unchanged.
- **Response (`200 OK`):** `Notification` JSON + `Cache-Control: no-store`.

### 3.3 `POST /api/v1/notifications/mark-all-read`

- **Audience:** Authenticated user (`actor.account.id`).
- **Request Body:** Same empty-body / strict `{}` contract as mark-read. Unexpected keys, arrays and scalar values return `422 VALIDATION_ERROR`; malformed nonempty JSON returns `400 BAD_REQUEST` before any mutation.
- **Behavior:** Sets `read_at = now()` on all rows where `recipient_id = actor.account.id AND read_at IS NULL`.
- **Response (`200 OK`):** `{ updatedCount: number }` (`markAllReadResponseSchema`, `z.strictObject({ updatedCount: z.number().int().nonnegative() })`) + `Cache-Control: no-store`. Repeated calls with zero unread rows return `200 { updatedCount: 0 }`.

### 3.4 `GET /api/v1/dashboard` (`DashboardDTO.unreadNotifications`)

- Per `api-specs.md` §6.9, every role variant in `dashboardSchema` (`packages/contracts/src/dashboard.ts`) includes:
  - `unreadNotifications: z.number().int().nonnegative()`
- Computed inside `ReportingRepository.Dashboard` as `SELECT count(*)::int FROM notifications WHERE recipient_id = :actorId AND read_at IS NULL`.

### 3.5 `POST /internal/jobs/sla-process` (Approved Decision B03)

- **Route Mounting:** Mounted at `/internal/jobs/sla-process` **outside `/api/v1`**. Any request to `/api/v1/internal/jobs/sla-process` returns `404`.
- **Machine-Only OIDC Authentication (B03):**
  - Requires `Authorization: Bearer <Google OIDC ID Token>`.
  - Verifies signature against Google OIDC JWKS (`https://www.googleapis.com/oauth2/v3/certs`), `iss` in `["https://accounts.google.com", "accounts.google.com"]`, exact `aud` matching `SLA_JOB_OIDC_AUDIENCE`, `email` matching `SLA_JOB_SERVICE_ACCOUNT_EMAIL`, `email_verified === true`, and `exp`/`nbf` validity.
  - **Explicitly rejects:**
    - Application user JWTs (`401 UNAUTHENTICATED` / `403 FORBIDDEN`)
    - Missing/malformed `Authorization` header (`401 UNAUTHENTICATED`)
    - Forged caller headers (`X-CloudScheduler`, `X-Internal-Caller`, etc.) without a valid OIDC token (`401 UNAUTHENTICATED`)
    - Valid Google OIDC token with wrong audience or non-allowlisted service account email (`403 FORBIDDEN`)
    - Server misconfiguration where `SLA_JOB_OIDC_AUDIENCE` or `SLA_JOB_SERVICE_ACCOUNT_EMAIL` is unset in non-test runtime (`503 SERVICE_UNAVAILABLE` / fail-closed).
- **Request Body:** Optional JSON `z.strictObject({ batchSize: z.number().int().min(1).max(500).default(100) }).optional()`. Empty body defaults `batchSize = 100`. Out-of-bounds (`<= 0`, `> 500`) or unknown keys -> `422 VALIDATION_ERROR`; malformed JSON -> `400 BAD_REQUEST`.
- **Response (`200 OK`):**
  - `slaProcessResultSchema`: `z.strictObject({ processedCount: z.number().int().nonnegative(), reminderCount: z.number().int().nonnegative(), escalationCount: z.number().int().nonnegative() })`
  - Header `Cache-Control: no-store`.

### 3.6 `POST /api/v1/admin/approval-tasks/search` (PR #98 Reference — B04)

- Defined in frozen `api-specs.md` `v1.0.1` §6.5.1 (`API-UI-ADD-01`) and coordinated with PR #98 (`B04`):
  - **Audience:** `ADMINISTRATOR` only (`401` anonymous, `403` non-Admin).
  - **Response:** `200 AdminApprovalTaskSummary[]` (`id`, `requestId`, `requestNumber`, `stageNumber`, `status`, `assignedReviewer`, `dueAt`, `overdue`, `version`, `createdAt`, `updatedAt`) + `X-Pagination` + `Cache-Control: no-store`.
  - **Default Query:** When `search` omits explicit filters, defaults to `status = ACTIONABLE` and `overdue = true` in active `PENDING` cycles, ordered by `dueAt asc, id asc`. `WAITING` tasks are never classified as overdue.
  - **Allowlisted Filters:** `status` (`EQUAL`/`NOTEQUAL`), `overdue` (`EQUAL`), `stageNumber` (`EQUAL`), `assignedReviewerId` (`EQUAL`), `dueAt` (`GREATER`/`LESSER`/`GREATEROREQUAL`/`LESSEROREQUAL`/`ISNULL`/`ISNOTNULL`), `requestNumber` (`EQUAL`/`CONTAINS`/`STARTWITH`); `searchTerm` targets `requestNumber` only.
  - **Privacy Invariant:** Never exposes title, form fields, amounts, attachments, comments, or detail authorization.

---

## 4. Error Mapping Summary

| Condition | HTTP Status | Machine Code |
| --- | --- | --- |
| Missing/expired/invalid user JWT or missing OIDC bearer on `/internal/jobs/sla-process` | `401` | `UNAUTHENTICATED` |
| Non-Admin calling `/admin/approval-tasks/search` or invalid OIDC `aud`/service-account `email` | `403` | `FORBIDDEN` |
| Missing or foreign-recipient notification `:id`, malformed notification `:id` UUID | `404` | `NOT_FOUND` |
| Malformed JSON body | `400` | `BAD_REQUEST` |
| Invalid search field/operator/sort, out-of-range pagination/batchSize, unknown body fields | `422` | `VALIDATION_ERROR` |
| Missing OIDC verifier config / transient JWKS outage | `503` | `SERVICE_UNAVAILABLE` |
