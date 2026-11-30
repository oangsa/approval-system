# Issue #17 Verification Ledger

**Feature:** `R17` Responsive & Polished UX, `O21` PDF Report Export, `O24` Dark Mode, `O25` Thai / English UI  
**Branch:** `feature/17-sprint-3-full-stack-pdf-reports-responsive-ui-dark-mode-i18n`  
**Current Status:** **Not Run** (Task T1 specification/planning phase only; no product code or tests executed yet).

---

## 1. Execution Summary

| Suite / Gate | Command | Status | Observed Result |
| --- | --- | --- | --- |
| Workspace typecheck, lint, tests, build | `npm run check` | Not Run | Pending T2–T4 implementation |
| Real PostgreSQL & built HTTP smoke | `RUN_BUILT_HTTP_SMOKE=1 npm run test:integration` | Not Run | Pending T2 implementation |
| Playwright browser E2E suite | `npm run test:e2e` | Not Run | Pending T4–T5 implementation |
| Diff hygiene | `git diff --check` | Not Run | Pending final verification |

---

## 2. Test Case Status (`I17-AC01` – `I17-AC12`)

| Test IDs | Linked Criteria | Status | Evidence / Notes |
| --- | --- | --- | --- |
| `PDF-UNIT-01..03` | `I17-AC01`, `I17-AC02`, `I17-AC06` | Not Run | Planned in `apps/api/tests/unit/reportPdfRenderer.test.ts` |
| `BIN-01..09`, `EP-075`, `API-07`, `API-10` | `I17-AC01`, `I17-AC02`, `I17-AC10` | Not Run | Planned in `apps/api/tests/integration/reportingPdf.test.ts` & `apps/api/tests/postgres/reportingDashboard.test.ts` |
| `CT-01` | `I17-AC01`, `I17-AC02` | Not Run | Planned in `packages/contracts/tests/reporting.test.ts` |
| `PREF-01`, `I18N-01..05` | `I17-AC04`–`I17-AC06`, `I17-AC10` | Not Run | Planned in `apps/web/tests/unit/preferences.test.ts`, `i18n.test.ts`, `apps/web/tests/components/preferences.test.tsx` |
| `UI-02..04`, `UI-16`, `UI-19..21`, `UI-23`, `UI-24` | `I17-AC03`–`I17-AC10` | Not Run | Planned in `apps/web/tests/components/` |
| `FT-040`, `FT-050..052`, `SEC-10`, `SEC-14` | `I17-AC01`–`I17-AC10` | Not Run | Planned across API/PostgreSQL/Web/E2E suites |
| `OPS-05`, `OPS-06`, `E2E-12..15` | `I17-AC01`–`I17-AC11` | Not Run | Planned in `e2e/reporting-dashboard-timeline.spec.ts`, `e2e/theme-i18n.spec.ts`, `e2e/responsive-a11y.spec.ts`, `e2e/session-isolation.spec.ts` |
| Independent teammate review & staged promotion | `I17-AC12` | Not Run | Pending implementation and PR review |
