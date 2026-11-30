# Issue #17 Implementation Plan

**Status:** Phase 0 / T1 specification & planning complete; product implementation and test execution are **Not Run**.  
**Branch:** `feature/17-sprint-3-full-stack-pdf-reports-responsive-ui-dark-mode-i18n`  
**Scope:** `R17` (`FR-040`), `O21` (`FR-050`), `O24` (`FR-051`), `O25` (`FR-052`) under `D17-01`–`D17-04`. Out of scope: `#14–#16`.

---

## 1. Execution Packets

| Packet | Scope | Dependencies | Deliverable & Verification Target |
| --- | --- | --- | --- |
| `T1` | Feature specifications (`sds.md`, `api-contract.md`, `data-contract.md`, `ui-contract.md`, `acceptance-criteria.md`, `sts.md`, `dod.md`, `plan.md`, `verification.md`) and planned entries in `docs/specs/test.md` and `docs/specs/traceability.md`. | Frozen specs + existing Sprint 2/3 baseline | All contracts reviewed and saved under `docs/` without claiming passes. |
| `T2` | Backend PDF export (`pdfkit` + bundled `Noto Sans Thai` font asset, `IReportPdfRenderer` port, `PdfKitReportRenderer`, `ReportingService.ExportPdf`, `POST /api/v1/reports/requests/pdf`, OpenAPI, CORS preflight, build font copying). | `T1` | `CT-01`, `PDF-UNIT-01..03`, `BIN-01..09`, `EP-075`, `API-07`, `API-10`, `SEC-10`, `FT-050` backend PostgreSQL checks. |
| `T3` | SSR cookie preferences (`workflow_theme`, `workflow_lang`), `root.tsx` SSR loader + flash-free system theme script, `ThemeProvider`, typed `en`/`th` dictionary (`satisfies Record<keyof typeof en, string>`), `I18nProvider`, API error-code mapper, `Asia/Bangkok` instant formatting vs calendar-only `YYYY-MM-DD`, Header & `/settings` & public switchers. | `T1` | `PREF-01`, `I18N-01..05`, `UI-03`, `UI-04`, `SEC-14`. |
| `T4` | Reports `Download current page as PDF` button + Blob download/abort/error handling, shared `StatusBadge` (light/dark + Lucide icons), full-app localization wiring, responsive `AppShell`/cards/forms/dialogs across `390/820/1440px`, keyboard focus & `prefers-reduced-motion: reduce`, account-switch/logout isolation. | `T2`, `T3` | `UI-02`, `UI-16`, `UI-19..21`, `UI-23`, `UI-24`, `FT-040`, `FT-051`, `FT-052`. |
| `T5` | Full integrated Playwright E2E (`E2E-12..15`, `OPS-05`, `OPS-06`), full workspace regression (`npm run check`, `test:integration`, `test:e2e`), truthful `verification.md`, independent PR review, and staged promotion workflow. | `T2`, `T3`, `T4` | `I17-AC11`, `I17-AC12` and release evidence. |

---

## 2. Forward & Reverse Traceability

| Issue #17 AC | Canonical FR / AC / Rules | Implementation Packets | Verification IDs |
| --- | --- | --- | --- |
| `I17-AC01` | `FR-050`, `AC-050`, `EP-075`, `D17-01`, `D17-03` | `T2` | `PDF-UNIT-01..03`, `BIN-01..06`, `EP-075`, `API-07`, `API-10`, `CT-01` |
| `I17-AC02` | `FR-050`, `AC-050`, `BR-068`, `BR-069`, `D17-01`, `D17-03` | `T2` | `BIN-07..09`, `FT-050`, `SEC-10`, `PDF-UNIT-01`, `E2E-12` |
| `I17-AC03` | `FR-050`, `AC-050`, `BR-073`, `UI-AC-08`, `D17-01` | `T4` | `UI-19`, `UI-20`, `FT-050`, `E2E-12`, `E2E-15` |
| `I17-AC04` | `FR-051`, `AC-051`, `UI-01`, `UI-AC-11`, `D17-02` | `T3` | `PREF-01`, `FT-051`, `UI-03`, `E2E-14`, `OPS-05` |
| `I17-AC05` | `FR-052`, `AC-052`, `UI-09`, `UI-AC-12`, `D17-02`, `D17-04` | `T3`, `T4` | `PREF-01`, `I18N-01`, `I18N-03`, `I18N-05`, `FT-052`, `UI-04`, `E2E-14`, `OPS-05` |
| `I17-AC06` | `FR-052`, `AC-052`, `BR-070`, `D17-04` | `T2`, `T3`, `T4` | `I18N-02`, `I18N-04`, `PDF-UNIT-02`, `PDF-UNIT-03`, `FT-052`, `UI-04`, `UI-24`, `OPS-05` |
| `I17-AC07` | `FR-040`, `FR-051`, `AC-040`, `AC-051`, `BR-071`, `UI-10`, `UI-AC-07`, `UI-AC-20` | `T3`, `T4` | `UI-02`, `UI-24`, `FT-051`, `OPS-05` |
| `I17-AC08` | `FR-040`, `AC-040`, `UI-02`, `UI-07`, `UI-AC-07`, `UI-AC-17` | `T4` | `FT-040`, `UI-16`, `UI-23`, `E2E-13` |
| `I17-AC09` | `FR-040`, `AC-040`, `BR-071`, `UI-11`, `UI-AC-07`, `UI-AC-20` | `T4` | `FT-040`, `UI-21`, `OPS-06`, `E2E-13` |
| `I17-AC10` | `FR-040`, `AC-040`, `BR-072`, `BR-073`, `UI-AC-05`, `UI-AC-10`, `SEC-14` | `T3`, `T4` | `SEC-14`, `PREF-01`, `UI-20`, `E2E-15` |
| `I17-AC11` | `NFR-007`, `NFR-010`, `test.md` §8 | `T5` | Full `npm run check`, `test:integration`, `test:e2e` |
| `I17-AC12` | Root `AGENTS.md` | `T5` | Independent teammate review & staged promotion |
