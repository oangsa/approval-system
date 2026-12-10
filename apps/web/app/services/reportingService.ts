import { reportSearchSchema, type ReportLabelLocale, type ReportSearch } from "@workflow/contracts";
import { reportingApi, type IExportReportPdfOptions } from "~/api/reporting";

export function searchReports(query: ReportSearch, signal?: AbortSignal, generation?: number, labelLocale?: ReportLabelLocale)
{
    return reportingApi.search(reportSearchSchema.parse(query), signal, generation, labelLocale);
}

export function exportReportPdf(query: ReportSearch, options?: IExportReportPdfOptions): Promise<void>
{
    return reportingApi.exportPdf(reportSearchSchema.parse(query), options);
}
