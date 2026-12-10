# Issue #17 UI Contract — PDF Export, Dark Mode, Thai/English i18n & Responsive Polish

**Status:** Implemented on the Issue #17 feature working tree; actual execution and remaining integration/review gates are recorded in [verification.md](verification.md).
**Authorities:** [ui-specs.md](../../specs/ui-specs.md), [styling-contract.md](../../specs/generics/styling-contract.md), [filter-search-guideline.md](../../specs/generics/filter-search-guideline.md), [reporting-dashboard-timeline ui-contract](../reporting-dashboard-timeline/ui-contract.md), `D17-01`–`D17-04`.

---

## 1. Reports PDF Export Interaction (`/reports`)

- **Trigger:** Secondary/primary action button labeled `Download current page as PDF` (Thai: `ดาวน์โหลดหน้านี้เป็น PDF` or verified dictionary wording) in `ReportsPage` header/toolbar alongside `Refresh report`.
- **Payload Parity (`D17-01`):** Clicking the button exports the **current** committed `criteria.query` (`dimension`, `search`, `searchTerm`, `orderBy`, `pageNumber`, `pageSize`)—never a broadened or unfiltered query.
- **Busy & Error States:**
  - Disables duplicate export click while `downloading === true` and announces busy state (`aria-busy` / live status text `Generating PDF…`).
  - Does **not** clear or mutate URL search params, active filters, sort order, page size, or current page.
  - On `200`, downloads the PDF Blob via temporary `<a download>` and immediately calls `URL.revokeObjectURL`.
  - On failure (`401`, `422`, `500`, `503`, or network error), displays a localized accessible alert preserving filters and showing `requestId` (`Support ID`) when provided.
  - Aborts via `AbortController` and suppresses stale completion if the user signs out, switches account (`generation` changes), or navigates away.

---

## 2. Theme Contract (`System / Light / Dark`, `O24`, `D17-02`)

- **Controls**
  - The public header and authenticated shell use a Sun/Moon button that switches between Light and Dark. Its localized accessible name describes the next theme. On narrow authenticated screens it sits in the account panel.
  - The `/settings` preferences section offers System, Light, and Dark.
- **Initial Resolution & Persistence:**
  - First visit (no `workflow_theme` cookie) defaults to `system` and follows OS `prefers-color-scheme`.
  - Switching to `light` or `dark` writes `workflow_theme` cookie (`Path=/; SameSite=Lax`) and applies/removes `.dark` on `<html>`.
  - Switching to `system` writes `workflow_theme=system` and immediately mirrors current OS `prefers-color-scheme`, updating dynamically if the OS preference changes.
  - Explicit `light` or `dark` ignores subsequent OS preference changes until changed back to `system`.
- **Zero Hydration Mismatch / Flash:** SSR reads `workflow_theme` cookie to render `.dark` immediately when explicit `dark`; when `system`, a small inline `<head>` script sets `.dark` from `matchMedia('(prefers-color-scheme: dark)')` before paint without accessing private data or causing React hydration mismatches.
- **Contrast & Surfaces:** Monochrome neutral canvas/cards (`#FFFFFF`/`#09090B` light, `#09090B`/`#18181B` dark via semantic CSS variables in `app.css`) with borders first, no decorative gradients, and Tailwind CSS only.

---

## 3. Language & Localization Contract (`en / th`, `O25`, `D17-04`)

- **Controls:** Accessible `English / ไทย` selector in header and `/settings` (plus public header/landing/auth pages).
- **Initial Resolution & Persistence:**
  - First visit (no `workflow_lang` cookie) detects initial language from `Accept-Language` (SSR) / `navigator.languages` (client): chooses `th` if the first supported tag is `th*`, `en` if `en*`, otherwise falls back to `en`.
  - Manual override persists in `workflow_lang` cookie (`Path=/; SameSite=Lax`), updates `<html lang>`, and survives page reloads and navigation.
- **Coverage & Fallback:**
  - Typed dictionary (`en` canonical, `th satisfies Record<keyof typeof en, string>`) + React Context (`PreferencesProvider` + `useI18n`); **no external i18n library**.
  - Translates all navigation labels, page titles, buttons, form labels/hints/validation messages, status/priority badges, table headers, pagination/empty/no-match states, confirmation dialogs, error messages (mapping `ApiFailure.code` and `details[].code` with safe English fallback), and `aria-label` attributes.
  - Dynamic request-type names, descriptions, field labels, and select option labels resolve through `resolveLocalizedText(value, locale)` with automatic English fallback when Thai is omitted/blank.
  - Long Thai and English strings wrap cleanly (`min-w-0`, `wrap-anywhere` / `break-words`) without clipping buttons, filter chips, or cards.
- **Date & Number Rules:**
  - All UTC timestamps (`createdAt`, `updatedAt`, `submittedAt`, `decidedAt`, `dueAt`, `publishedAt`, `generatedAt`) format in `Asia/Bangkok` using the active locale.
  - Calendar-only `YYYY-MM-DD` form fields and date inputs stay `YYYY-MM-DD` without timezone conversion.
  - Monetary totals use exact decimal formatting without floating-point arithmetic.

---

## 4. Semantic Status, Responsive Layout, Accessibility & Motion (`R17`)

- **Semantic Status Badges (`UI-10`, `UI §2.3`):**
  - Shared `StatusBadge` renders localized text + `lucide-react` icon (`aria-hidden="true"`) + accessible light/dark tones:
    - `DRAFT`: neutral/slate (`FileEdit` / `CircleDashed`)
    - `PENDING`: amber (`Clock` / `CircleDot`)
    - `RETURNED`: blue (`RotateCcw`)
    - `APPROVED`: green (`CheckCircle2`)
    - `REJECTED`: red (`XCircle`)
    - `WITHDRAWN`: neutral/dim gray (`Ban`)
  - Task statuses `WAITING` (neutral) and `ACTIONABLE` (amber) are visually distinct; overdue indicator adds a warning/destructive chip without replacing the formal request status; `PriorityBadge` remains visually distinct from request status.
- **Responsive Shell & Collections (`UI-02`, `UI-07`, `UI §4.2`):**
  - Desktop (`>=1024px`): independently collapsible sidebar (expanded ~248px), sticky top header, content max-width (`max-w-7xl` / ~1440px).
  - Tablet (`768–1023px`): narrower sidebar/rail and responsive 1–2 column forms.
  - Mobile (`<768px`): focus-managed modal drawer opened by header menu button (`Escape` & close button return focus to trigger), single-column forms/wizard/detail tabs, and **compact accessible cards** for Requests (`/requests`) and Review Queue (`/reviews`) derived from the same server query/actions as desktop tables. Zero whole-page horizontal overflow across `390px`, `820px`, and `1440px` viewports.
- **Keyboard, Focus & Reduced Motion (`UI §3`, `UI-21`, `OPS-06`):**
  - Skip-to-main link, visible `focus-visible` rings on all controls, keyboard-accessible sort buttons, arrow/tab-operable 4-tab Request Detail, `aria-invalid` + `aria-describedby` errors, and focus trap + trigger restoration on all dialogs (`DecisionDialog`, `ReportFiltersDialog`, `RequestFiltersDialog`, `ConfirmDialog`, mobile drawer).
  - Subtle Tailwind transitions (`transition-colors`, `transition-transform`, `transition-opacity`) for hover/focus, drawer, and dialog/tab states, disabled cleanly under `@media (prefers-reduced-motion: reduce)` (`motion-reduce:transition-none`, `motion-reduce:animate-none`) without delaying actions or server responses.
- **Account Isolation & Safe Errors (`UI §§13–14`):**
  - Distinct initial skeleton, refreshing status, empty dataset, filtered zero-match (`Reset filters`), and recoverable error (`Retry` + `Support ID`) states.
  - AbortController + session `generation` guard prevents stale responses from rendering after logout or user switch; private data never enters SSR HTML or preference cookies.

## PR #101 remediation behavior

The rejection controls use theme-aware destructive foreground colors (`--destructive-foreground`) with at least 4.5:1 text contrast across Light, Dark, and System themes. Persistent decision and collaboration errors (and maximum comment-length validation) are projected in the active language at render time with localized support/request ID labels without restarting network operations. PDF export and PDF retry are available only after the current report scope and load attempt succeed (including pagination recovery and valid zero-group results), and malformed or empty `application/pdf` responses lacking a `%PDF-` header are rejected safely with their `requestId` before triggering a file save.

## Post-f0f1c80 PR #101 remediation behavior (Round 5)

- **Render-time safe errors & `requestId` parity (`R5-B01`):** `RequestTypeFilter`, `RequestEditPage`, `RevisionHistory` (revision list and snapshot loads), `useRequestTypeSelection` -> `RequestListPage`, `RequestWizard` (`reviewUpdatedForm` catch), and HTTP `LoginForm` failures (`400`/`422`/`429`/`5xx`) store failure causes in state, project localized error messages at render time across `en <-> th` without refetching or resubmitting, and display the exact `requestId` (`Support ID`) when provided by `ApiFailure`. Invalid credentials (`401`) and ID-less network failures omit `requestId`, and `AbortError`/unmount/session-generation guards suppress stale updates.
- **Modal focus trapping & nested-dialog isolation (`R5-B02`, `I17-AC09`):** All modal `<dialog>` surfaces (`CollectionDialog`, `DecisionDialog`, `RequestOwnerActions`, `RequestWizard`, `RequestTypesListPage`, `RequestTypeEditorPage`, and the `AppShell` mobile drawer) share `trapDialogTab`, wrapping `Tab`/`Shift+Tab` across visible enabled controls while skipping `display: none`, `visibility: hidden`, `[hidden]`, `:disabled`, `[inert]`, and nested `<dialog>` descendants. `CollectionDialog` isolates `Tab`, `onCancel` (`Escape`), and backdrop `onClick` to the active topmost dialog (`event.target === event.currentTarget` + `stopPropagation()`), and `EscalationsPage`/`ReassignDialog` closes on non-stale Cancel/Escape without refetching so trigger focus restores cleanly while stale `409` Close-and-refresh/Escape still refetches.
- **Canonical report label search vs localized display (`R5-N03`, `D17-01`):** `ReportsPage` localizes displayed `STATUS`/`OUTCOME` aggregate labels and filter chips in the UI, while `searchTerm: { name: "label", value }` continues matching canonical server-side aggregate labels without altering frozen report query semantics.


- **Report label sorting:** When Label ascending or descending is selected, the report list and PDF request use the current UI language. The server orders the authorized groups before paginating. Switching languages refreshes a label-sorted result with the same filters, sort direction, and page. The PDF embeds Sarabun and preserves the returned row order.
