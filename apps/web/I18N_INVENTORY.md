# Web localization implementation inventory

Updated after the Sprint 3 staging integration to include the Issue #14–#16 screens. Passing checks and remaining review gates are recorded in [verification](../../docs/features/pdf-report-design-localization/verification.md).

One shared preference context supplies the active locale. `en.ts` composes the canonical key set and `th.ts` satisfies that key set; feature catalogs preserve the same typed API. User-written content, configured English/Thai editor values, stable codes/operator keys, route identities, query semantics and calendar-only dates remain unchanged. Unknown error codes retain a sanitized English fallback as specified.

## Foundation

| File (relative to `apps/web/app/`) | Implementation |
| --- | --- |
| `app.css` | Light/dark/system semantic tokens and Thai typography; Tailwind remains the styling system. |
| `lib/i18n/adminMessages.ts` | Typed messages, locale/error/metadata utilities, or Gregorian Bangkok/decimal-safe display formatting. |
| `lib/i18n/en.ts` | Typed messages, locale/error/metadata utilities, or Gregorian Bangkok/decimal-safe display formatting. |
| `lib/i18n/errors.ts` | Typed messages, locale/error/metadata utilities, or Gregorian Bangkok/decimal-safe display formatting. |
| `lib/i18n/formatters.ts` | Typed messages, locale/error/metadata utilities, or Gregorian Bangkok/decimal-safe display formatting. |
| `lib/i18n/index.ts` | Typed messages, locale/error/metadata utilities, or Gregorian Bangkok/decimal-safe display formatting. |
| `lib/i18n/reportReviewMessages.ts` | Typed messages, locale/error/metadata utilities, or Gregorian Bangkok/decimal-safe display formatting. |
| `lib/i18n/requestsMessages.ts` | Typed messages, locale/error/metadata utilities, or Gregorian Bangkok/decimal-safe display formatting. |
| `lib/i18n/routeLocale.ts` | Typed messages, locale/error/metadata utilities, or Gregorian Bangkok/decimal-safe display formatting. |
| `lib/i18n/sharedMessages.ts` | Typed messages, locale/error/metadata utilities, or Gregorian Bangkok/decimal-safe display formatting. |
| `lib/i18n/th.ts` | Typed messages, locale/error/metadata utilities, or Gregorian Bangkok/decimal-safe display formatting. |
| `modules/preferences/preferences.ts` | Typed SSR cookie and Accept-Language resolution; non-sensitive persistence only. |
| `modules/preferences/preferencesContext.tsx` | Theme/language state, live system theme, cookie writer and document attributes; independent of authentication. |
| `root.tsx` | Uses shared locale/messages for user-facing text and configured metadata where applicable. |

## Shared controls

| File (relative to `apps/web/app/`) | Implementation |
| --- | --- |
| `components/collections/CollectionDialog.tsx` | Uses shared locale/messages and exports shared `trapDialogTab` focus-wrapping and nested-dialog `Tab`/`onCancel`/backdrop `onClick` isolation across modal `<dialog>` elements. |
| `components/collections/RequestCollection.tsx` | Uses shared locale/messages for user-facing text and configured metadata where applicable. |
| `components/forms/FieldRenderer.tsx` | Uses shared locale/messages for user-facing text and configured metadata where applicable. |
| `components/forms/LineItemsEditor.tsx` | Uses shared locale/messages for user-facing text and configured metadata where applicable. |
| `components/forms/ManagedForm.tsx` | Caller-supplied copy; no independent static interface strings. |
| `components/layout/PageHeader.tsx` | Caller-supplied copy; no independent static interface strings. |
| `components/layout/ProductIdentity.tsx` | Uses shared locale/messages for user-facing text and configured metadata where applicable. |
| `components/preferences/LanguageControl.tsx` | Uses shared locale/messages for user-facing text and configured metadata where applicable. |
| `components/preferences/ThemeControl.tsx` | Uses shared locale/messages for user-facing text and configured metadata where applicable. |
| `components/status/PriorityBadge.tsx` | Uses shared locale/messages for user-facing text and configured metadata where applicable. |
| `components/status/StatusBadge.tsx` | Uses shared locale/messages for user-facing text and configured metadata where applicable. |

## Public and shell

| File (relative to `apps/web/app/`) | Implementation |
| --- | --- |
| `modules/auth/LoginForm.tsx` | Retains failure cause in state, translates HTTP/validation/network errors at render time across `en <-> th` without resubmit, displays exact `requestId` for `400`/`422`/`429`/`5xx` while omitting `requestId` on `401` and ID-less network failures, and ignores stale rejections on unmount/`AbortError`. |
| `modules/landing/LandingPage.tsx` | Uses shared locale/messages for user-facing text and configured metadata where applicable. |
| `modules/shell/AppShell.tsx` | Uses shared locale/messages for user-facing text and configured metadata where applicable. |
| `modules/shell/ProtectedLayout.tsx` | Uses shared locale/messages for user-facing text and configured metadata where applicable. |
| `modules/shell/navigation.ts` | Uses shared locale/messages for user-facing text and configured metadata where applicable. |
| `routes/auth/login.tsx` | Uses shared locale/messages for user-facing text and configured metadata where applicable. |
| `routes/home.tsx` | Uses shared locale/messages for user-facing text and configured metadata where applicable. |
| `routes/settings/index.tsx` | Uses shared locale/messages for user-facing text and configured metadata where applicable. |
| `routes/unauthorized/index.tsx` | Uses shared locale/messages for user-facing text and configured metadata where applicable. |

## Request workflows

| File (relative to `apps/web/app/`) | Implementation |
| --- | --- |
| `modules/requests/ApprovalProgress.tsx` | Uses shared locale/messages for user-facing text and configured metadata where applicable. |
| `modules/requests/ApprovalTab.tsx` | Uses shared locale/messages for user-facing text and configured metadata where applicable. |
| `modules/requests/AuditTimeline.tsx` | Uses shared locale/messages for user-facing text and configured metadata where applicable. |
| `modules/requests/DiscussionFilesPanel.tsx` | Uses shared locale/messages for user-facing text and configured metadata where applicable. |
| `modules/requests/RequestDetailPage.tsx` | Uses shared locale/messages for user-facing text and configured metadata where applicable. |
| `modules/requests/RequestDetailTabs.tsx` | Uses shared locale/messages for user-facing text and configured metadata where applicable. |
| `modules/requests/RequestEditPage.tsx` | Stores load failure cause in state and derives localized error copy and exact support `requestId` (`collection.requestId`) at render time without refetching on locale change. |
| `modules/requests/RequestFiltersDialog.tsx` | Uses shared locale/messages for user-facing text and configured metadata where applicable. |
| `modules/requests/RequestListPage.tsx` | Renders localized selection/filter failures and exact support `requestId` from `useRequestTypeSelection` alongside localized collection controls and responsive cards. |
| `modules/requests/RequestOwnerActions.tsx` | Uses shared locale/messages for user-facing text and configured metadata where applicable. |
| `modules/requests/RequestResult.tsx` | Uses shared locale/messages for user-facing text and configured metadata where applicable. |
| `modules/requests/RequestTypeFilter.tsx` | Stores option-load failure cause in state and renders localized error copy and exact support `requestId` (`collection.requestId`) across `en <-> th` without refetching. |
| `modules/requests/RequestWizard.tsx` | Preserves form inputs, dynamic field validation, and `reviewUpdatedForm` failure `cause` in state so localized error text and support `requestId` re-translate at render time without extra refetches. |
| `modules/requests/RevisionHistory.tsx` | Stores revision-list and snapshot failure causes in state and derives localized error messages and exact support `requestId` at render time without stale snapshots or locale-triggered refetches. |
| `modules/requests/RevisionViewer.tsx` | Uses shared locale/messages for user-facing text and configured metadata where applicable. |
| `modules/requests/WorkingAttachmentsUploader.tsx` | Uses shared locale/messages for user-facing text and configured metadata where applicable. |
| `modules/requests/requestListQuery.ts` | Canonical query/date validation is unchanged; consumers translate its presentation failures. |
| `modules/requests/requestPresentation.ts` | Localized status/priority/task helpers; safe transport adapters retained; independent navigator detection removed. |
| `modules/requests/useRequestTypeSelection.ts` | Caches authorized metadata per session generation; derives selection errors and exact support `requestId` from the active locale at render time without resetting selection or refetching. |

## Reviews, reports and dashboard

| File (relative to `apps/web/app/`) | Implementation |
| --- | --- |
| `modules/dashboard/DashboardPage.tsx` | Uses shared locale/messages for user-facing text and configured metadata where applicable. |
| `modules/reports/ReportFilters.tsx` | Uses shared locale/messages for user-facing text and configured metadata where applicable. |
| `modules/reports/ReportsPage.tsx` | Localizes displayed `STATUS`/`OUTCOME` labels and filter chips while `searchTerm: { name: "label", value }` matches canonical server-side aggregate labels without altering frozen query semantics. |
| `modules/reports/reportQuery.ts` | Canonical query/date validation is unchanged; consumers translate its presentation failures. |
| `modules/reviews/DecisionActions.tsx` | Uses shared locale/messages for user-facing text and configured metadata where applicable. |
| `modules/reviews/DecisionDialog.tsx` | Uses shared locale/messages for user-facing text and configured metadata where applicable. |
| `modules/reviews/ReviewQueuePage.tsx` | Uses shared locale/messages for user-facing text and configured metadata where applicable. |
| `modules/reviews/ReviewTaskPage.tsx` | Uses shared locale/messages for user-facing text and configured metadata where applicable. |
| `modules/reviews/formatDue.ts` | Uses shared locale/messages for user-facing text and configured metadata where applicable. |
| `modules/reviews/reviewQueueQuery.ts` | Canonical query/date validation is unchanged; consumers translate its presentation failures. |

## Administration

| File (relative to `apps/web/app/`) | Implementation |
| --- | --- |
| `modules/admin/policies/ApprovalPolicyEditorPage.tsx` | Uses shared locale/messages for user-facing text and configured metadata where applicable. |
| `modules/admin/policies/ConfigurationListPage.tsx` | Uses shared locale/messages for user-facing text and configured metadata where applicable. |
| `modules/admin/policies/ConfigurationLookup.tsx` | Retains language-neutral selection metadata and semantic lookup failures in state; derives localized labels and errors at render time without locale-triggered refetches. |
| `modules/admin/policies/ConfigurationReference.tsx` | Retains language-neutral selection state and derives localized labels at render time without locale-triggered refetches. |
| `modules/admin/policies/configurationError.ts` | Uses shared locale/messages for user-facing text and configured metadata where applicable. |
| `modules/admin/requestTypes/ConditionBuilder.tsx` | Uses shared locale/messages for user-facing text and configured metadata where applicable. |
| `modules/admin/requestTypes/FieldEditorCard.tsx` | Uses shared locale/messages for user-facing text and configured metadata where applicable. |
| `modules/admin/requestTypes/RequestTypeEditorPage.tsx` | Uses shared locale/messages for user-facing text and configured metadata where applicable. |
| `modules/admin/requestTypes/RequestTypePreview.tsx` | Uses shared locale/messages for user-facing text and configured metadata where applicable. |
| `modules/admin/requestTypes/RequestTypesListPage.tsx` | Retains semantic list/toggle failures and configured metadata in state; derives localized labels, errors, and support IDs at render time without locale-triggered refetches. |

## Integrated reviewer, escalation and notification screens

| File (relative to `apps/web/app/`) | Implementation |
| --- | --- |
| `lib/i18n/incomingMessages.ts` | Shared typed copy for delegation, escalation routing and assignment labels. |
| `lib/i18n/notificationMessages.ts` | Shared typed inbox, bell, pagination, destination and canonical event messages. |
| `modules/delegations/{DelegationsPage,DelegationForm,ReviewerPicker}.tsx` | Localized lists, scopes, status labels, picker, Bangkok date-time fields, validation and retry messages. |
| `modules/admin/escalations/{EscalationsPage,ReassignDialog}.tsx` | Localized filters, sort options, task status, Bangkok deadline display, stale result recovery and reassignment. |
| `modules/reviews/{ReviewQueuePage,BulkApprovalPanel}.tsx` | Localized assignment and task-selection labels, confirmations, ordered results and per-item errors. |
| `modules/notifications/{NotificationBell,NotificationEntry,NotificationList,NotificationProvider,NotificationsPage}.tsx` | Localized inbox and bell controls, status and retry messages, Bangkok timestamps and live unread counts. |
| `modules/notifications/notificationCopy.ts` | Matches the canonical English event payloads for translation and preserves historical or custom notification text. |
| `services/{notificationService,reviewerManagementService}.ts` | Keep queries, record labels and destination values independent of language. |

## Integrated account and department screens

| File (relative to `apps/web/app/`) | Implementation |
| --- | --- |
| `lib/i18n/accountMessages.ts` | Shared typed copy for registration, recovery, account security and account administration. |
| `modules/accounts/{AccountSecurity,AdminDepartmentsPage,AdminUserForms,AdminUserPage,AdminUsersPage}.tsx` | Localized security and administration forms, role and department controls, validation, safe API errors and recovery. |
| `modules/accounts/{OneTimeSecrets,PublicAccountPage,RecoveryGrantForm}.tsx` and `modules/accounts/accountPresentation.ts` | Localized account entry and recovery flows, one-time credential prompts and Bangkok recovery grant expiry. |
| `routes/auth/{register,recover,assisted-reset}.tsx`, `routes/admin/{users/index,users/detail,departments/index}.tsx`, and `routes/settings/index.tsx` | Localized route metadata and preference controls on account surfaces. |
| `services/accountService.ts` | Preserves failure codes and request IDs for localization at render time. |

## Related orchestration and verification

`services/configurationService.ts` resolves configured type selections with the caller’s locale while preserving language-neutral metadata (`code`, `name`, `labelKey`), English fallback, and server sorting. `ReportsPage.tsx` localizes displayed `STATUS`/`OUTCOME` labels and filter chips while report label searches (`searchTerm: { name: "label", value }`) match canonical server-side aggregate labels without altering frozen query semantics. `RequestTypesListPage.tsx`, `ConfigurationLookup.tsx`, and `ConfigurationReference.tsx` retain language-neutral metadata and semantic failures in state and derive localized labels and error messages at render time without locale-triggered refetches. Shared binary API/service/download files preserve authenticated bytes, filename sanitization, object-URL cleanup, and generation/abort guards. PDF content remains the API’s aggregate-only projection; selecting a UI language does not alter the frozen report wire labels or backend query.

Component coverage includes dictionary/placeholder parity, error-code mapping and support IDs, manual language changes preserving wizard and admin edits, English-only configured metadata, decision validation, status focus, and existing request/attachment regressions. Browser coverage and screenshots are recorded separately; automated route coverage is not a substitute for the user’s independent visual/accessibility review.

## PR #101 collaboration and decision feedback

Decision errors and discussion comment, revision, attachment, submission and download errors retain their semantic failure until render. The active locale determines the displayed message and support ID label without restarting requests. Comment length validation uses the shared maximum and localized interpolation. Round-5 remediation (`R5-B01`, `R5-B02`) extends render-time localized failure + `requestId` presentation to `LoginForm`, `RequestTypeFilter`, `RequestEditPage`, `RevisionHistory`, `useRequestTypeSelection` -> `RequestListPage`, and `RequestWizard` (`reviewUpdatedForm`), and shares `trapDialogTab` + nested `<dialog>` event isolation across modal dialogs.
