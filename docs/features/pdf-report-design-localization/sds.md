# Issue #17 System Design Specification (SDS) — PDF Report Export, Responsive Design, Dark Mode & Localization

**Status:** Implemented on the Issue #17 feature working tree; actual execution and remaining integration/review gates are recorded in [verification.md](verification.md).
**Branch:** `feature/17-sprint-3-full-stack-pdf-reports-responsive-ui-dark-mode-i18n`
**Capabilities:** `R17` (`FR-040`, `AC-040`), `O21` (`FR-050`, `AC-050`), `O24` (`FR-051`, `AC-051`), `O25` (`FR-052`, `AC-052`)
**Authorities:** [specifications.md](../../specs/specifications.md), [srs.md](../../specs/srs.md), [system-sds.md](../../specs/system-sds.md), [api-specs.md](../../specs/api-specs.md) §§2.2–2.5, 4, 6.8, [ui-specs.md](../../specs/ui-specs.md) §§1–6, 12.3, 13–15, [styling-contract.md](../../specs/generics/styling-contract.md), [filter-search-guideline.md](../../specs/generics/filter-search-guideline.md), [test.md](../../specs/test.md), [traceability.md](../../specs/traceability.md), [sprint-3.md](../../sprints/sprint-3.md).

> **Scope Boundary:** Issues `#14–#16` (reviewer reassignment/delegation/bulk decisions, admin user management/self-registration/password recovery, and notifications/SLA escalation) are **out of scope** for Issue `#17`. Issue `#17` builds cleanly on the existing codebase without adding `#14–#16` features or altering database schemas/migrations.

---

## 1. Locked Architecture Decisions

1. **`D17-01` — Current-Page PDF Export & Shared Search Reuse:** `POST /api/v1/reports/requests/pdf` reuses `reportSearchSchema` (`@workflow/contracts`) and `ReportingService.Search()` to export the **current** filtered, searched, sorted, and paged report view. The Reports page trigger label is `Download current page as PDF` (plus Thai equivalent).
2. **`D17-02` — Non-Sensitive SSR-Readable Preference Cookies:** Theme (`system | light | dark`, default `system`) and language (`en | th`) are stored exclusively in non-sensitive, client- and SSR-readable HTTP cookies (`workflow_theme`, `workflow_lang`). No database table, column, migration, or server-side user-preference endpoint is added.
3. **`D17-03` — PDFKit + Embedded Sarabun + Aggregates-Only Renderer:** Backend PDF generation uses **PDFKit** (`pdfkit`) with an embedded **Sarabun** TrueType font asset so Thai and Latin text render deterministically without glyph boxes. The PDF renderer accepts **aggregates only** (`ReportAggregateRow[]`, `IPagination`, validated `ReportSearch` summary, and `generatedAt` formatted in `Asia/Bangkok`) and never receives raw requests, revisions, dynamic fields, comments, attachments, or requester PII.
4. **`D17-04` — Typed Dictionary + React Context + Timezone Discipline:** Frontend localization uses a strict typed dictionary (`en` canonical object; `th satisfies Record<keyof typeof en, string>`) and React Context (`PreferencesProvider` + `useI18n`) with **no external i18n library**. Instants display in `Asia/Bangkok`; calendar-only `YYYY-MM-DD` values remain unconverted. No new database migrations are created.

---

## 2. Backend Design (`apps/api`) — PDF Report Export (`O21`)

### 2.1 Clean Architecture Layers

- **Domain (`apps/api/src/Domains/Reporting/Ports.ts`):**
  - Define an aggregate-only PDF rendering contract (`IReportPdfDocumentInput` and `IReportPdfRenderer.Render(input): Promise<Uint8Array>`).
  - `IReportPdfDocumentInput` contains only `query: ReportSearch`, `result: IPageResult<ReportAggregateRow>` (aggregate items and pagination), and `generatedAt: Date`. No domain dependency on `pdfkit` or HTTP objects.
  - Reuse `reportScope(actor)` (`ReportingRules.ts`) and `IReportingUnitOfWork` unchanged.
- **Application (`apps/api/src/Applications/Reporting/ReportingService.ts`):**
  - `ReportingService.Search(actor, query)` remains the single source of truth for identity re-verification (`CurrentActor`), role scoping (`reportScope`), repeatable-read read-only transaction, filtering, grouping, sorting, and pagination.
  - Add `ReportingService.ExportPdf(actor, query)` (or compose `Search` + `IReportPdfRenderer.Render`) that:
    1. Calls `this.Search(actor, query)` to obtain `{ items, pagination }` under identical authorization and repeatable-read snapshot rules.
    2. Captures `this.now()` as `generatedAt` and passes only `{ query, result: { items, pagination }, generatedAt }` to `IReportPdfRenderer`.
- **Infrastructure (`apps/api/src/Infrastructures/Reporting/ReportPdfRenderer.ts`):**
  - Implements `IReportPdfRenderer` using `pdfkit` (`PDFDocument`) and bundled Sarabun font files (e.g., `apps/api/assets/fonts/Sarabun-Regular.ttf` and `Sarabun-Bold.ttf`, resolved relative to package root / build output with explicit existence check at startup or render time). The bundled Sarabun files are unmodified [Google Fonts assets](https://github.com/google/fonts/tree/main/ofl/sarabun) distributed with the included SIL Open Font License.
  - Renders:
    - Monochrome document header: product title (`Workflow and Approval System — Request Report`), dimension label, `Generated at: <Asia/Bangkok formatted timestamp> (Asia/Bangkok)`.
    - Applied filter & query summary: `Page X of Y (Total groups: N)`, `Sort`, `Search label`, and active `status` / `typeId` / `departmentId` / `createdAt` bounds (formatting UTC filter instants in `Asia/Bangkok` while keeping `ReportAggregateRow.label` intact).
    - Tabular aggregate rows (`Group`, `Requests` right-aligned) supporting Thai and English text wrapping across pages, plus explicit `"No matching report groups for this page/filter."` row when `rows.length === 0`.
  - Collects emitted chunks into a `Buffer` (`%PDF-1.x ... %%EOF`) with deterministic completion and error propagation.
  - Build packaging (`apps/api/package.json` and container runtime): copy `assets/fonts/` alongside `dist/index.js` or mark `pdfkit` external as required by Node 24 ESM bundling so font/AFM loading works identically in `tsx`, Vitest, and `node dist/index.js`.
- **Presentation (`apps/api/src/Presentations/Routes/ReportingRoutes.ts`, `createApplication.ts`, `cors.ts`):**
  - Register `POST /api/v1/reports/requests/pdf` (`parse: "none"`):
    - `requireAuthentication(request.headers.get("authorization"), identity.authenticate)` -> `401 UNAUTHENTICATED` on missing/invalid/revoked/disabled session.
    - Parse JSON body (`400 BAD_REQUEST` on malformed JSON) and validate strictly with `reportSearchSchema.safeParse(body)` (`422 VALIDATION_ERROR` on unknown fields, invalid operators, malformed UUID/ISO dates, or reversed `createdAt` bounds).
    - Call `service.ExportPdf(actor, query.data)`.
    - Return `new Response(pdfBuffer, { status: 200, headers })` with:
      - `Content-Type: application/pdf`
      - `Content-Disposition: attachment; filename="requests-report-${dimension.toLowerCase()}-page-${pageNumber}.pdf"`
      - `Cache-Control: no-store`
      - `X-Content-Type-Options: nosniff`
      - (`X-Request-Id` and CORS headers applied by `createApplication.ts` lifecycle hooks).
  - Update `createReportingOpenApi()` to document `POST /api/v1/reports/requests/pdf` returning `application/pdf` + `Content-Disposition` header.
  - Update `createApplication.ts` CORS `OPTIONS` preflight `allowedReporting` condition to permit `method === "POST" && path === "/api/v1/reports/requests/pdf"`. `cors.ts` already exposes `Content-Disposition` and `X-Request-Id`.

---

## 3. Frontend Design (`apps/web`) — Theme, Localization & Responsive Polish

### 3.1 Non-Sensitive SSR-Readable Preference Cookies (`D17-02`)

- Cookie names (implementation constants in `apps/web/app/modules/preferences/preferenceCookies.ts`):
  - `workflow_theme`: `"system" | "light" | "dark"` (default `"system"`).
  - `workflow_lang`: `"en" | "th"` (default resolved on first visit from request `Accept-Language` during SSR or `navigator.languages` / `navigator.language` in client fallback, preferring `th` if the first supported tag is `th*`, `en` if `en*`, otherwise `en`).
- Attributes: `Path=/; SameSite=Lax; Max-Age=31536000` (and `Secure` when `window.location.protocol === "https:"`). Not `HttpOnly`, because client controls write user-selected preferences immediately and SSR loaders read them from `request.headers.get("cookie")`.
- Security guard: parser strictly validates against allowlists (`system | light | dark`, `en | th`); invalid/unexpected values fall back safely and are never echoed raw into DOM or API headers. No auth tokens, user IDs, roles, or private request data are ever stored in preference cookies.

### 3.2 SSR Hydration & Theme Engine (`O24`)

- **`apps/web/app/root.tsx`:**
  - Add a public, non-sensitive `loader` that parses only `Cookie` (`workflow_theme`, `workflow_lang`) and `Accept-Language` (zero private user/session/API data).
  - Render `<html lang={initialLang} className={initialTheme === "dark" ? "dark" : undefined} suppressHydrationWarning={initialTheme === "system"}>` (or deterministic pre-hydration sync script in `<head>` that checks `document.documentElement.classList.toggle("dark", matchMedia("(prefers-color-scheme: dark)").matches)` ONLY when `initialTheme === "system"` so the first paint matches OS preference without flashing light mode or mismatching React hydration).
- **`PreferencesProvider` (`apps/web/app/modules/preferences/preferencesContext.tsx`):**
  - Exposes `{ theme, resolvedTheme, setTheme }`:
    - `theme`: `"system" | "light" | "dark"`
    - `resolvedTheme`: `"light" | "dark"`
    - `setTheme(next)`: updates state, writes `workflow_theme` cookie, and synchronizes `document.documentElement.classList`.
  - When `theme === "system"`, attaches `window.matchMedia("(prefers-color-scheme: dark)")` `change` listener to update `resolvedTheme` and `.dark` class live; when `theme` is `"light"` or `"dark"`, ignores OS theme changes.
- **Tokens (`apps/web/app/app.css`):**
  - Keep Tailwind CSS v4 (`@custom-variant dark (&:is(.dark *));`) as the sole styling system.
  - Define centralized semantic status/tone CSS tokens or utility variants for Light and Dark modes (monochrome neutral base `#FFFFFF`/`#09090B` and semantic `DRAFT`, `PENDING`, `RETURNED`, `APPROVED`, `REJECTED`, `WITHDRAWN`, `WAITING`, `ACTIONABLE`, and overdue danger/warning accents) meeting readable contrast in both themes.

### 3.3 Localization Engine (`O25`, `D17-04`)

- **Typed Dictionary (`apps/web/app/lib/i18n/en.ts`, `th.ts`, and domain message catalogs):**
  - `export const en = { ... } as const;` (canonical English source).
  - `export const th = { ... } as const satisfies Record<keyof typeof en, string>;`
  - Compiler enforces 100% key parity between `en` and `th` at `typecheck` time without any third-party i18n dependency.
  - Lightweight pure helper `interpolate(template, params)` for safe `{param}` interpolation (e.g., `Page {current} of {total}`), plus typed API error mapper translating stable `ApiFailure.code` and `details[].code` (e.g., `UNAUTHENTICATED`, `FORBIDDEN`, `NOT_FOUND`, `VALIDATION_ERROR`, `FORM_FIELD_NOT_APPLICABLE`, `FORM_DEFINITION_CHANGED`, `BUDGET_LIMIT_EXCEEDED`, `CONFIGURATION_INCOMPLETE`, `AMBIGUOUS_APPROVAL_POLICY`, `SELF_APPROVAL_FORBIDDEN`, `APPROVAL_TASK_STALE`, `INVALID_REQUEST_TRANSITION`, `IDEMPOTENCY_CONFLICT`, `FILE_TOO_LARGE`, `UNSUPPORTED_MEDIA_TYPE`, `RATE_LIMITED`, `SERVICE_UNAVAILABLE`, `INTERNAL_ERROR`) with English server fallback when an unmapped code occurs.
- **Context (`apps/web/app/modules/preferences/preferencesContext.tsx`, consumed through `apps/web/app/lib/i18n/index.ts`):**
  - One `PreferencesProvider` owns theme and language. `useI18n()` exposes `{ locale, setLocale, t }`; `formatInstantBangkok`, `formatCalendarDateIso`, and `formatCurrency` are shared functions, and configured metadata uses `resolveLocalizedText` from contracts.
  - `setLocale(next)` updates state, persists `workflow_lang` cookie, and updates `document.documentElement.lang`.
  - `localizeText(value)` delegates to `@workflow/contracts`'s `resolveLocalizedText(value, locale)` for dynamic request types, fields, and select options (automatic English fallback).
  - `formatInstant(isoUtc, style?)` formats UTC ISO instants strictly in `timeZone: "Asia/Bangkok"` using `locale === "th" ? "th-TH" : "en-GB"` (or consistent readable format), replacing scattered `toLocaleString(undefined, ...)` calls so UI dates match the user's selected language in Bangkok time.
  - `formatDateOnly(yyyyMmDd)` preserves `YYYY-MM-DD` calendar-only dates without converting to a `Date` timezone instant.

### 3.4 Reports PDF Export UI (`O21`)

- **`apps/web/app/api/reporting.ts` & `apps/web/app/services/reportingService.ts`:**
  - Add `reportingApi.downloadPdf(body: ReportSearch, signal?: AbortSignal, generation?: number): Promise<{ blob: Blob; filename: string }>` using `apps/web/app/api/http.ts` auth/refresh/session-generation guards (accepting `application/pdf`, parsing JSON error envelope if `!response.ok`, validating non-empty PDF blob, extracting safe filename from `Content-Disposition` with fallback `requests-report.pdf`).
- **`apps/web/app/modules/reports/ReportsPage.tsx`:**
  - Add `Download current page as PDF` button (`ActionButton` with Lucide `FileDown` icon) in the report actions area.
  - Sends the exact current `criteria.query` (active `dimension`, `search` filters, `searchTerm`, `orderBy`, `pageNumber`, `pageSize`).
  - Tracks local `downloading` state (disables duplicate click while active, announces accessible busy status, does NOT mutate URL search params or clear filters).
  - Creates object URL (`URL.createObjectURL(blob)`), triggers download anchor, and immediately revokes (`URL.revokeObjectURL(url)`).
  - Displays localized recoverable error alert (including `requestId` when returned by server) if generation/download fails, leaving displayed report rows and filters intact.
  - Aborts in-flight download on unmount, filter change if superseded, or logout/session-generation change.

### 3.5 Shared Semantic Status, Responsive Shell, Keyboard & Reduced Motion (`R17`)

- **Shared `StatusBadge` (`apps/web/app/components/status/StatusBadge.tsx`):**
  - Centralizes request status (`DRAFT`, `PENDING`, `RETURNED`, `APPROVED`, `REJECTED`, `WITHDRAWN`), approval task status (`WAITING`, `ACTIONABLE`, `APPROVED`, `REJECTED`, `RETURNED`, `CANCELLED`), and optional overdue warning indicator using `lucide-react` icons (`aria-hidden="true"`), localized label text, and semantic light/dark Tailwind classes. Replaces duplicate inline tone maps (`RequestResult.tsx`, `RequestListPage.tsx`, `ReviewQueuePage.tsx`, `LandingPage.tsx`).
- **`AppShell` & `Settings` (`apps/web/app/modules/shell/AppShell.tsx`, `apps/web/app/routes/settings/index.tsx`):**
  - Use the shared Sun/Moon Light/Dark button in public and authenticated headers and in the narrow authenticated account panel. Provide `System / Light / Dark` in `/settings`. Keep English and Thai language controls in the headers, account panel, and Settings.
  - Translate sidebar navigation items, section headers (`Workspace` / `Administration`), breadcrumbs/page titles, account menu, skip link (`Skip to main content`), and mobile drawer trigger/close controls.
  - Maintain desktop (`>=1024px` ~248px sidebar), tablet (`768–1023px` adapted rail/two-column forms), and mobile (`<768px` focus-managed modal drawer + compact accessible cards for Requests & Review Queue + single-column forms/wizard/detail + zero whole-page horizontal overflow at `390px`, `820px`, `1440px`).
- **Accessibility & Motion (`apps/web/app/app.css` & components):**
  - Enforce visible `focus-visible:ring-2` outlines on all interactive controls, keyboard-accessible sort buttons, `aria-invalid` + `aria-describedby` field errors, dialog focus trap and focus return on close, and `prefers-reduced-motion: reduce` support disabling non-essential CSS transitions/animations without delaying submit/decision/download completion.
  - Ensure all existing screens (`LandingPage`, `LoginPage`, `DashboardPage`, `RequestListPage`, `RequestWizard`, `RequestDetailTabs`, `DiscussionFilesPanel`, `AuditTimeline`, `ReviewQueuePage`, `ReviewTaskPage`, `DecisionDialog`, `ReportsPage`, `Admin` request-type/policy/assignment/budget pages, `Settings`, `Unauthorized`, `ErrorBoundary`) consume `useI18n` and `StatusBadge` cleanly and clear user-scoped state on `generation` change or logout.

## Implementation reconciliation — 2026-12-03

The canonical `en` and `th` objects compose typed shared, requester, administration, and report/review catalogs. Each Thai catalog satisfies the matching English key set; the composed Thai dictionary also satisfies `Record<keyof typeof en, string>`. This keeps one typed translation API while allowing independent feature ownership. No new i18n dependency, preference API, schema migration, or authorization path was introduced.

The root loader serializes only preferences and a client-detection flag. Public metadata uses the same root locale. Authenticated data stays client-driven; session-generation and abort guards remain authoritative. Record-loading effects in the request-type and policy editors do not depend on display language, preserving unsaved edits when the user changes language.

`StatusBadge` accepts a ref/tab index so it remains the focus target when an owner action disappears. Network/malformed failures retain localized contextual recovery guidance; HTTP failures map stable codes and field details, preserving support IDs. `AppShell` keeps desktop collapse separate from its native modal mobile drawer. Production images copy API font assets with the workspace and resolve external PDFKit at runtime.

## PR #101 remediation behavior

`app.css` defines a semantic `--destructive-foreground` token (`--color-destructive-foreground`) paired with `--destructive` across Light, explicit `.dark`, and OS dark media branches so solid destructive actions maintain at least 4.5:1 contrast. Decision and collaboration state retains semantic failures and renders localized feedback on demand without adding `locale` to data-fetching effect dependencies. Report export readiness depends on the successful current scope and attempt. The PDF-specific download rechecks cancellation and session generation after `FileReader` completes, then checks the `%PDF-` signature before saving; this signature is not a complete integrity check. Attachment binary handling remains independent.

The owner-approved Zod 4.6.6 security update shares one internal UTC timestamp schema across the existing contracts. It preserves the previously accepted minute, second and arbitrary fractional-second UTC strings without normalization, while rejecting invalid calendar/clock values and offsets. The oversized-report-filter regression asserts early size rejection before per-element failures accumulate; no HTTP shape or database migration changes are introduced.
