import { z } from "zod";
import { reportAggregateRowSchema, type ReportSearch } from "@workflow/contracts";
import { httpBinaryDownload, httpPageFor } from "./http";

export interface IExportReportPdfOptions
{
    signal?: AbortSignal;
    expectedGeneration?: number;
}

export async function exportPdf(query: ReportSearch, options?: IExportReportPdfOptions): Promise<void>
{
    const fallbackFileName = `requests-report-${query.dimension.toLowerCase()}-page-${query.pageNumber}.pdf`;
    await httpBinaryDownload("/v1/reports/requests/pdf", {
        method: "POST",
        body: query,
        signal: options?.signal,
        generation: options?.expectedGeneration,
        expectedContentType: "application/pdf",
        accept: "application/pdf",
        fallbackFileName,
        defaultFileName: "request-report.pdf",
    });
}

export const reportingApi = {
    search: (body: ReportSearch, signal?: AbortSignal, generation?: number) => httpPageFor("/v1/reports/requests/search", z.array(reportAggregateRowSchema), { method: "POST", body, signal, generation }),
    exportPdf,
};
