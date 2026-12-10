import { z } from "zod";
import { reportAggregateRowSchema, type ReportLabelLocale, type ReportSearch } from "@workflow/contracts";
import { abortFailure, httpBinary, httpPageFor } from "./http";
import { ApiFailure } from "./errors";
import { currentGeneration } from "./tokenStore";
import { triggerBrowserDownload } from "~/lib/download";

export interface IExportReportPdfOptions
{
    signal?: AbortSignal;
    expectedGeneration?: number;
    labelLocale?: ReportLabelLocale;
}

export async function exportPdf(query: ReportSearch, options?: IExportReportPdfOptions): Promise<void>
{
    const fallbackFileName = `requests-report-${query.dimension.toLowerCase()}-page-${query.pageNumber}.pdf`;
    const generation = options?.expectedGeneration ?? currentGeneration();
    const result = await httpBinary("/v1/reports/requests/pdf", {
        method: "POST",
        body: query,
        signal: options?.signal,
        generation,
        headers: options?.labelLocale ? { "Accept-Language": options.labelLocale } : undefined,
        expectedContentType: "application/pdf",
        accept: "application/pdf",
        fallbackFileName,
        defaultFileName: "request-report.pdf",
    });
    let signature: string;
    try
    {
        signature = await new Promise<string>((resolve, reject) =>
        {
            const reader = new FileReader();
            reader.onload = () => resolve(typeof reader.result === "string" ? reader.result : "");
            reader.onerror = () => reject(reader.error);
            reader.readAsText(result.blob.slice(0, 5));
        });
    }
    catch (cause)
    {
        if (options?.signal?.aborted || generation !== currentGeneration()) throw abortFailure();
        throw new ApiFailure({ kind: "network", message: "Network request failed", cause });
    }
    if (options?.signal?.aborted || generation !== currentGeneration()) throw abortFailure();
    if (signature !== "%PDF-")
    {
        throw new ApiFailure({ kind: "malformed", code: "INVALID_BINARY_RESPONSE", message: "Invalid PDF response", requestId: result.requestId ?? undefined });
    }
    triggerBrowserDownload(result.blob, result.fileName);
}

export const reportingApi = {
    search: (body: ReportSearch, signal?: AbortSignal, generation?: number, labelLocale?: ReportLabelLocale) =>
        httpPageFor("/v1/reports/requests/search", z.array(reportAggregateRowSchema), {
            method: "POST", body, signal, generation,
            headers: labelLocale ? { "Accept-Language": labelLocale } : undefined,
        }),
    exportPdf,
};
