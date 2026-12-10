# Issue #17 API Contract — PDF Report Export & Preference Cookies

**Status:** Implemented on the Issue #17 feature working tree; actual execution and remaining integration/review gates are recorded in [verification.md](verification.md).
**Authorities:** [api-specs.md](../../specs/api-specs.md) §§2.1–2.5, 4, 5.9, 6.8–6.10, `D17-01`–`D17-04`.

---

## 1. `POST /api/v1/reports/requests/pdf` (`EP-075`)

Exports the **current** filtered, searched, sorted, and paged report view as an `application/pdf` binary stream using the exact same request schema and visibility scoping as `POST /api/v1/reports/requests/search` (`D17-01`).

### 1.1 Request

- **Method & Path:** `POST /api/v1/reports/requests/pdf`
- **Authentication:** Required (`Authorization: Bearer <accessToken>`). Active user, non-revoked session family, and current `authVersion` are re-verified against PostgreSQL inside `ReportingService.Search()`.
- **Request Headers:**
  - `Authorization: Bearer <accessToken>` (required)
  - `Content-Type: application/json` (required)
  - `X-Request-Id: <uuid>` (optional; validated/normalized by server, otherwise generated)
- **Request Body:** Strict `reportSearchSchema` (`@workflow/contracts`):
  - `dimension`: `"STATUS" | "TYPE" | "DEPARTMENT" | "OUTCOME"` (default `"STATUS"`)
  - `pageNumber`: integer `1..10000` (default `1`)
  - `pageSize`: integer `1..100` (default `20`)
  - `search`: array (max 20) of bounded filter predicates:
    - `{ name: "status", condition: "EQUAL" | "NOTEQUAL", value: RequestStatus }`
    - `{ name: "typeId", condition: "EQUAL", value: uuid }`
    - `{ name: "departmentId", condition: "EQUAL", value: uuid }`
    - `{ name: "departmentId", condition: "ISNULL" | "ISNOTNULL" }`
    - `{ name: "createdAt", condition: "GREATEROREQUAL" | "LESSER", value: ISO-8601 UTC datetime }` (reversed bounds rejected with `422`)
  - `searchTerm`: optional `{ name: "label", value: trimmed string 1..200 chars }`
  - `orderBy`: `"key asc" | "key desc" | "label asc" | "label desc" | "count asc" | "count desc"` (default `"key asc"`)
  - Unknown keys (`strictObject`), unsupported operators, non-UTC timestamps, or invalid UUIDs are rejected.

Both report endpoints accept a single `Accept-Language: en` or `Accept-Language: th` header for label sorts. The server sorts by the displayed labels using that language's PostgreSQL ICU collation, with group key as the stable tie-breaker, before selecting the page. An absent or unsupported value retains canonical ordering. Report labels in JSON and PDF, canonical search matching, and key/count sorts keep their existing semantics.

### 1.2 Success Response (`200 OK`)

- **Status:** `200 OK`
- **Headers:**
  - `Content-Type: application/pdf`
  - `Content-Disposition: attachment; filename="requests-report-<dimension>-page-<pageNumber>.pdf"` (ASCII safe filename, e.g., `requests-report-status-page-1.pdf`; no path separators or control characters)
  - `Cache-Control: no-store`
  - `X-Content-Type-Options: nosniff`
  - `X-Request-Id: <uuid>`
  - CORS headers when `Origin` is allowed (`Access-Control-Expose-Headers` includes `X-Pagination, X-Request-Id, Location, Content-Disposition`).
- **Body:** Raw PDF binary bytes (`%PDF-1.x` header through `%%EOF` trailer) rendered by PDFKit with embedded Sarabun. **No JSON success wrapper.**
- **Scope & Content Parity:**
  - Exported rows, group labels, counts, and page totals (`currentPage` / `totalPages` / `totalCount`) are produced from the exact `ReportingService.Search()` snapshot for the same `ReportSearch` payload and label-sort language.
  - **Requester only:** aggregates over own requests.
  - **Reviewer only:** aggregates over requests with an actionable non-self slot in the active stage/cycle; historic-only handlers gain zero visibility.
  - **Administrator:** organization-wide aggregate counts only; zero private request titles, fields, line items, comments, attachments, or requester PII appear in the PDF.
  - **Multi-role users:** deduplicated union of permitted scopes (Admin sees organization aggregates; non-Admin Requester+Reviewer sees deduplicated union of own and current actionable requests).

### 1.3 Error Responses

All errors return JSON (`application/json; charset=utf-8`) matching `errorResponseSchema` (`{ statusCode, code, message, error, requestId, details? }`) with `Cache-Control: no-store` and `X-Request-Id`:

| HTTP | `code` | Trigger |
| --- | --- | --- |
| `400` | `BAD_REQUEST` | Malformed/unparseable JSON body |
| `401` | `UNAUTHENTICATED` | Missing/invalid/expired Bearer token, disabled account, or revoked session |
| `403` | `FORBIDDEN` | Disallowed CORS `Origin` or unsupported preflight method/header |
| `422` | `VALIDATION_ERROR` | `reportSearchSchema` failure (unknown field, unsupported operator, malformed UUID/instant, out-of-range page, reversed `createdAt` bounds) |
| `500` | `INTERNAL_ERROR` | Sanitized unexpected rendering/server failure (zero stack traces, SQL, or storage keys) |
| `503` | `SERVICE_UNAVAILABLE` | Temporary database unavailability |

### 1.4 CORS Preflight (`OPTIONS`)

- `createApplication.ts` permits `OPTIONS /api/v1/reports/requests/pdf` for `Access-Control-Request-Method: POST` with allowed headers `Authorization`, `Content-Type`, `X-Request-Id`.
- `Access-Control-Expose-Headers` exposes `X-Pagination, X-Request-Id, Location, Content-Disposition`.

---

## 2. Non-Sensitive Browser/SSR Preference Cookies (`D17-02`)

Theme (`O24`) and UI language (`O25`) require **no new API endpoints** and **no database persistence**. Both preferences travel only as non-sensitive HTTP cookies between the browser and the React Router SSR server:

| Cookie Name | Allowed Values | Default when Absent / Invalid | Attributes | Sensitivity |
| --- | --- | --- | --- | --- |
| `workflow_theme` | `system`, `light`, `dark` | `system` | `Path=/; SameSite=Lax; Max-Age=31536000` (+ `Secure` over HTTPS) | Non-sensitive UI preference only; never used for auth or API scoping |
| `workflow_lang` | `en`, `th` | First supported `Accept-Language` / `navigator.languages` (`th*` -> `th`, `en*` -> `en`), else `en` | `Path=/; SameSite=Lax; Max-Age=31536000` (+ `Secure` over HTTPS) | Non-sensitive UI preference only; API responses remain language-neutral (`en` fallback + stable `code`) |
