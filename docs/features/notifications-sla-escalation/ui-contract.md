# UI Contract — Issue #15: Notifications, SLA & Admin Escalation

**Status:** Implemented & integrated with PR #98 (`b4ceadb`)\
**Authorities:** [UI Specs](../../specs/ui-specs.md) (§§11.6, 12.1, 13–15, `UI-08`, `UI-12`, `UI-AC-18`, `UI-AC-19`), [Styling Contract](../../specs/generics/styling-contract.md), and [API Contract](api-contract.md)

---

## 1. Shared `NotificationProvider` & Session Isolation (`UI-AC-18`)

- Mount `NotificationProvider` inside `ProtectedLayout` (`apps/web/app/modules/shell/ProtectedLayout.tsx`) as `<NotificationProvider key={generation}>` wrapping `<AppShell>`.
- **Single Shared State:** Both `NotificationBell` (header) and `/notifications` (inbox page) consume `NotificationProvider` so unread counts, mark-read updates, mark-all-read mutations, and visibility/interval revalidations stay synchronized without split state or duplicate timers. While `/notifications` is mounted, its active query (`filter`, `pageNumber`, `pageSize`) is registered with `NotificationProvider` so 45-second visible polls and visibility-return checks revalidate both the header bell and the open inbox; unmounting `/notifications` deactivates the inbox query so header polling continues without unnecessary inbox requests.
- **Session Generation & Mutation-vs-Poll Race Protection:**
  - `NotificationProvider` tracks the active session `generation` (from `useSession()`) and a monotonic `mutationEpoch` counter.
  - Every poll or inbox search captures `{ capturedGeneration, capturedMutationEpoch }` and passes an `AbortSignal`.
  - When a fetch resolves, its result is applied **only if** `capturedGeneration === currentGeneration` and `capturedMutationEpoch === currentMutationEpoch`. Starting and settling mutations invalidate searches, and searches are deferred while a mutation is pending. After the final mutation settles, authoritative refresh restores counts, preview, inbox rows and pagination. Responses begun before or during mutations cannot overwrite fresher state or stamp a newly created notification as read.
  - On the Unread tab, successful read mutations refresh pagination and clamp an empty out-of-range page to a valid page, keeping the route query synchronized. Correction waits until router navigation is idle, including during loading and submitting; if navigation is cancelled, it rechecks the active query and preserves its filter. Successful mutation recovery clears stale errors.
  - On logout, `401` expiration, or account switch (`generation` change), `ProtectedLayout` unmounts `AppShell` and `NotificationProvider`, aborting in-flight requests and clearing all cached notifications and unread badges immediately (`UI-AC-18`, `E2E-15`).
  - Zero private notification data is serialized into public SSR HTML (`SEC-14`).

---

## 2. `NotificationBell` (Authenticated Header)

- Rendered in `AppShell` top bar using Lucide `Bell` (`lucide-react`).
- **Unread Count Source:** Calls `POST /api/v1/notifications/search` with `{ pageNumber: 1, pageSize: 5, search: [{ name: "readAt", condition: "ISNULL" }], orderBy: "createdAt desc" }` and reads `X-Pagination.totalCount` (single-read updates use the returned server row; mark-all keeps cached values until authoritative searches return).
- **Visibility-Aware Polling (`UI-08`):**
  - Polls every **45 seconds** (`45_000 ms`) while `document.visibilityState === "visible"`.
  - Pauses polling while `document.visibilityState === "hidden"`.
  - Immediately triggers a refresh when `visibilitychange` returns to `"visible"`.
- **Accessible Controls:**
  - Button/link with localized `aria-label` (EN/TH, e.g., `"Notifications, 3 unread"` / `"การแจ้งเตือนที่ยังไม่อ่าน 3 รายการ"`).
  - Unread badge displays integer count (`99+` visual cap while `aria-label` announces exact `totalCount`).
  - Clicking navigates to `/notifications` (or opens quick-access link to `/notifications`), keeping keyboard focus visible (`UI-21`).

---

## 3. `/notifications` Page (`UI-08`)

- Protected route registered under `ProtectedLayout` in `apps/web/app/routes.ts` (`route("notifications", ...)`), plus sidebar entry in `AppShell` / `navigation.ts` with Lucide `Bell`.
- **Filter & Pagination Controls:**
  - Filter tabs/buttons: **All** (`search: []`) and **Unread** (`search: [{ name: "readAt", condition: "ISNULL" }]`).
  - Server-side pagination (`pageNumber`, `pageSize = 20`, deterministic order `createdAt desc, id asc`).
- **Actions:**
  - **Mark all read:** Calls `POST /api/v1/notifications/mark-all-read`, shows pending busy state, updates items and header badge using authoritative server state/re-query. Disabled when `unreadCount === 0` or busy.
  - **Per-item Mark as read:** Calls `PATCH /api/v1/notifications/:id/read`, disabled while that row's request is in flight, updates `readAt` and decrements unread count cleanly.
- **Formatting & Safe Target Navigation:**
  - Timestamps formatted in `Asia/Bangkok` (`UTC+07:00`) localized to active EN/TH UI language, with unread/read status never communicated by color alone (explicit text badge + icon/indicator, `BR-071`).
  - Safe target links by `kind`:
    - `TASK_ASSIGNED`, `TASK_REASSIGNED`, `TASK_OVERDUE_REMINDER` -> `/reviews/${taskId}` (when `taskId` present).
    - `REQUEST_APPROVED`, `REQUEST_REJECTED`, `REQUEST_RETURNED` -> `/requests/${requestId}` (when `requestId` present).
    - `REQUEST_WITHDRAWN` -> no destination link; recipients can still read and mark the notification read.
    - `TASK_ESCALATED` -> **`/admin/escalations?taskId=${taskId}`** (safe task UUID query parameter only; **never** links directly to `/requests/${requestId}` per `UI-specs §11.6`).
- **Required States:** Skeleton loading, distinct empty state for All vs. Unread, error banner with retry button (never clearing prior safe inputs or crashing), keyboard accessible, responsive desktop/mobile layout, light/dark semantic tokens, Tailwind-only styling, and `prefers-reduced-motion` compliance.

---

## 4. `/admin/escalations` Integration (`UI-12`, `UI-AC-19` — B04 Integrated)

Integrated with PR #98 (`b4ceadb`):

- **Route & Navigation:** Administrator-only navigation item and route `/admin/escalations`, consuming `POST /api/v1/admin/approval-tasks/search` (`AdminApprovalTaskSummary[]`). A valid `taskId` activates task-focused navigation. The page in the URL is a hint. The queue checks that page first, then scans the remaining authorized pages with the same filters, sort and page size. The matching row displays the `Escalated task` badge.
- **History & Filters:** Automatic page corrections replace the current history entry and trigger a fresh UUID check. Back, Forward and reload each verify the linked UUID. Filter changes retain task focus within the new results. Selecting a page explicitly clears `taskId` and resumes ordinary queue browsing.
- **Recovery:** Invalid UUIDs produce a validation error before search. After an exhausted search the queue reports that the task is unavailable or resolved in the current routing search. Search failures and repeated queue movement show a retryable error. Navigation and session changes cancel stale searches.
- **Pending navigation priority:** The thin escalation route reads the real React Router navigation state and supplies a required pending-state property to the page. Both `loading` and `submitting` suspend lookup. A layout-effect guard aborts the active controller when the pending state, committed location or session changes; every async continuation verifies the current operation and latest committed navigation state before updating results, showing errors or replacing the URL. Requests that resolve or reject despite cancellation have no effect. Explicit navigation always wins.
- **Navigation recovery & correction budget:** If navigation settles on another page, no queue lookup restarts. If it is superseded and settles on the escalation page, the current URL is verified afresh. Automatic replacements retain `replace: true`, trigger exact UUID revalidation after loaders settle and preserve the existing maximum of two corrections across their own pending states. Pending filter changes cannot be overwritten by the old lookup.
- **Default & Filtered Queue:**
  - Default view queries overdue `ACTIONABLE` slots in active `PENDING` cycles (`status = ACTIONABLE`, `overdue = true`), ordered by `dueAt asc`.
  - Supports filters for `status` (`ACTIONABLE` / `WAITING`), `overdue`, `stageNumber` (`1` / `2`), `assignedReviewerId`, `dueAt` range, and `requestNumber` search. `WAITING` slots display `dueAt` as unset (`—`) and never show an overdue indicator.
- **Minimal Projection & Reassign Handoff:**
  - Displays `requestNumber` (no title/description/body/attachments/comments), `stageNumber`, `assignedReviewer.displayName`, `status`, `dueAt` (`Asia/Bangkok`), overdue indicator, and `version`.
  - **Reassign** opens confirmation dialog with eligible reviewer lookup, required trimmed `reason`, preserved `dueAt` notice, `expectedVersion`, and `Idempotency-Key`, submitting to `POST /api/v1/approval-tasks/:id/reassign` and refreshing the admin search list on success (`UI-15`, `E2E-11`).
  - Handles `409 APPROVAL_TASK_STALE` by disabling stale confirmation and offering authoritative refresh (`UI §13`).

## PR #100 remediation behavior

- The shared `modules/preferences/languagePreference.ts` store supplies Thai/English across the shell and notification surfaces. The explicit header language selection persists and overrides the first supported browser language; English is the fallback and stable SSR/hydration snapshot. Browser storage failures keep the current-tab selection usable. This shared preference was explicitly authorized on 2026-12-03.
- Controls, accessibility labels, Bangkok timestamps and all eight canonical event title/message pairs use the same effective language. Request labels, stage numbers and enum values remain intact; unrecognized historical/custom content keeps its original text. No notification record or wire contract changes.
- Mark-all does not infer `readAt` or zero unread counts from `updatedCount`. Its pending state covers authoritative bell and active inbox reconciliation. Failed refresh retains cached rows with a visible error and retry; retry repeats the search, not the mutation.
