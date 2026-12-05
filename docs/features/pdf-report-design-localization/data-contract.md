# Issue #17 Data Contract — PDF Aggregates & Preference State

**Status:** Implemented on the Issue #17 feature working tree; actual execution and remaining integration/review gates are recorded in [verification.md](verification.md).
**Authorities:** [specifications.md](../../specs/specifications.md) §8, [api-specs.md](../../specs/api-specs.md) §§2.1, 6.8, [reporting-dashboard-timeline data contract](../reporting-dashboard-timeline/data-contract.md), `D17-01`–`D17-04`.

---

## 1. Persistence & Migration Boundary

- **No New Migrations:** Issue `#17` introduces **zero** Drizzle schema changes, **zero** SQL migrations, and **zero** seed changes.
- **Database Reads:** `POST /api/v1/reports/requests/pdf` executes inside the existing read-only `repeatable read` transaction via `ReportingUnitOfWork` and `ReportingRepository.Search()`, reusing existing tables and indexes (`requests`, `request_types`, `departments`, `approval_cycles`, `approval_stages`, `approval_slots`, `users`, `user_roles`, `session_families`).
- **No Preference Storage in PostgreSQL:** Theme (`system | light | dark`) and language (`en | th`) are not stored in `users` or any database table (`D17-02`).

---

## 2. PDF Renderer Data Boundary (`D17-03`)

To guarantee that PDF exports cannot leak confidential request payloads or bypass row-level/role visibility:

### 2.1 Allowed Input Contract (`IReportPdfDocumentInput`)

```ts
export interface IReportPdfDocumentInput
{
    query: ReportSearch;
    result: IPageResult<ReportAggregateRow>;
    generatedAt: Date;
}
```

- `result.items`: Only validated `ReportAggregateRow` objects (`{ dimension, key, label, count }`) returned by `ReportingService.Search()` for the authenticated actor.
- `result.pagination`: `{ currentPage, pageSize, totalPages, totalCount, hasPrevious, hasNext }` matching `X-Pagination` of `POST /api/v1/reports/requests/search`.
- `query`: Validated `ReportSearch` criteria (`dimension`, `pageNumber`, `pageSize`, `search`, `searchTerm`, `orderBy`). Filter timestamps (`createdAt`) are converted for display in `Asia/Bangkok` only; raw SQL predicates are never passed.
- `generatedAt`: Server `Date` instant formatted in `Asia/Bangkok` (`YYYY-MM-DD HH:mm Asia/Bangkok` or equivalent explicit Bangkok label).

### 2.2 Explicitly Prohibited PDF Data

The PDF renderer interface MUST NOT accept or read:
- Individual `requests` rows, `requestNumber`, `title`, or `justification`
- `request_revisions`, `request_field_values`, or `request_items`
- `request_comments` or `attachments` (`fileName`, `storageKey`)
- User emails, `requesterId`, `actorId`, tokens, or session identifiers

---

## 3. Timezone & Date Representation (`D17-04`)

| Data Category | Wire / Storage Format | UI & PDF Presentation Rule |
| --- | --- | --- |
| System instants (`createdAt`, `updatedAt`, `submittedAt`, `decidedAt`, `dueAt`, `generatedAt`, `publishedAt`) | ISO-8601 UTC (`...Z`) / `timestamptz` | Always format for display in `Asia/Bangkok` using the active UI locale (`th-TH` or `en-GB` in UI; explicit `Asia/Bangkok` label in PDF metadata/filters). |
| Calendar-only form `DATE` fields & report filter date inputs | `YYYY-MM-DD` string | Keep exact calendar date `YYYY-MM-DD` without converting to a `Date` instant or shifting across timezones. Report filter conversion (`reportQuery.ts`) maps Bangkok calendar day start (`00:00:00+07:00`) to inclusive UTC `GREATEROREQUAL` and following-day start to exclusive UTC `LESSER`. |
| Monetary quantities / amounts | Canonical decimal string (`"1200.50"`) | Format via exact decimal / `BigInt` formatter without JS floating-point conversion. |

---

## 4. Client/SSR Preference State Contract (`D17-02`, `D17-04`)

- **Cookie State:**
  - `workflow_theme` ∈ `{"system", "light", "dark"}` (default `"system"`).
  - `workflow_lang` ∈ `{"en", "th"}` (default from `Accept-Language` / `navigator.languages`, else `"en"`).
- **Dictionary Shape:**
  - `en`: canonical `const` key-value map (`Record<string, string>` literal keys).
  - `th`: `satisfies Record<keyof typeof en, string>` ensuring compile-time completeness.
- **Session Isolation:** On logout, `401` session expiration, or user-identity change (`generation` increment in `tokenStore`), in-memory React state, cached queries, and in-flight `AbortController` requests (including PDF downloads) are cleared immediately; non-sensitive `workflow_theme` and `workflow_lang` cookies remain user-device UI preferences only.
