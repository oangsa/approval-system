# Web localization implementation inventory

Working tree over backend commit `6ba0c1e`, updated 2026-12-03. This is an implementation inventory; actual passing checks, failures and outstanding review gates belong in [verification](../../docs/features/pdf-report-design-localization/verification.md). It does not claim that unavailable #14–#16 screens were implemented or reviewed.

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
| `components/collections/CollectionDialog.tsx` | Uses shared locale/messages for user-facing text and configured metadata where applicable. |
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
| `modules/auth/LoginForm.tsx` | Uses shared locale/messages for user-facing text and configured metadata where applicable. |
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
| `modules/requests/RequestEditPage.tsx` | Uses shared locale/messages for user-facing text and configured metadata where applicable. |
| `modules/requests/RequestFiltersDialog.tsx` | Uses shared locale/messages for user-facing text and configured metadata where applicable. |
| `modules/requests/RequestListPage.tsx` | Uses shared locale/messages for user-facing text and configured metadata where applicable. |
| `modules/requests/RequestOwnerActions.tsx` | Uses shared locale/messages for user-facing text and configured metadata where applicable. |
| `modules/requests/RequestResult.tsx` | Uses shared locale/messages for user-facing text and configured metadata where applicable. |
| `modules/requests/RequestTypeFilter.tsx` | Uses shared locale/messages for user-facing text and configured metadata where applicable. |
| `modules/requests/RequestWizard.tsx` | Uses shared locale/messages for user-facing text and configured metadata where applicable. |
| `modules/requests/RevisionHistory.tsx` | Uses shared locale/messages for user-facing text and configured metadata where applicable. |
| `modules/requests/RevisionViewer.tsx` | Uses shared locale/messages for user-facing text and configured metadata where applicable. |
| `modules/requests/WorkingAttachmentsUploader.tsx` | Uses shared locale/messages for user-facing text and configured metadata where applicable. |
| `modules/requests/requestListQuery.ts` | Canonical query/date validation is unchanged; consumers translate its presentation failures. |
| `modules/requests/requestPresentation.ts` | Localized status/priority/task helpers; safe transport adapters retained; independent navigator detection removed. |
| `modules/requests/useRequestTypeSelection.ts` | Caches authorized metadata; derives selection errors from the active locale without resetting selection. |

## Reviews, reports and dashboard

| File (relative to `apps/web/app/`) | Implementation |
| --- | --- |
| `modules/dashboard/DashboardPage.tsx` | Uses shared locale/messages for user-facing text and configured metadata where applicable. |
| `modules/reports/ReportFilters.tsx` | Uses shared locale/messages for user-facing text and configured metadata where applicable. |
| `modules/reports/ReportsPage.tsx` | Uses shared locale/messages for user-facing text and configured metadata where applicable. |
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
| `modules/admin/policies/ConfigurationLookup.tsx` | Uses shared locale/messages for user-facing text and configured metadata where applicable. |
| `modules/admin/policies/ConfigurationReference.tsx` | Uses shared locale/messages for user-facing text and configured metadata where applicable. |
| `modules/admin/policies/configurationError.ts` | Uses shared locale/messages for user-facing text and configured metadata where applicable. |
| `modules/admin/requestTypes/ConditionBuilder.tsx` | Uses shared locale/messages for user-facing text and configured metadata where applicable. |
| `modules/admin/requestTypes/FieldEditorCard.tsx` | Uses shared locale/messages for user-facing text and configured metadata where applicable. |
| `modules/admin/requestTypes/RequestTypeEditorPage.tsx` | Uses shared locale/messages for user-facing text and configured metadata where applicable. |
| `modules/admin/requestTypes/RequestTypePreview.tsx` | Uses shared locale/messages for user-facing text and configured metadata where applicable. |
| `modules/admin/requestTypes/RequestTypesListPage.tsx` | Uses shared locale/messages for user-facing text and configured metadata where applicable. |

## Related orchestration and verification

`services/configurationService.ts` resolves configured type selections with the caller’s locale while preserving English fallback and server sorting. Shared binary API/service/download files preserve authenticated bytes, filename sanitization, object-URL cleanup, and generation/abort guards. PDF content remains the API’s aggregate-only projection; selecting a UI language does not alter the frozen report wire labels or backend query.

Component coverage includes dictionary/placeholder parity, error-code mapping and support IDs, manual language changes preserving wizard and admin edits, English-only configured metadata, decision validation, status focus, and existing request/attachment regressions. Browser coverage and screenshots are recorded separately; automated route coverage is not a substitute for the user’s independent visual/accessibility review. Integration of future #14–#16 consumers remains a separate gate.
