import { useI18n } from "~/lib/i18n";
import { useEffect, useMemo, useRef, useState } from "react";
import { Download, Loader2 } from "lucide-react";
import { reportDimensionSchema, requestStatusSchema } from "@workflow/contracts";
import { isApiFailure } from "~/api/errors";
import { ActionButton } from "~/components/actions/ActionButton";
import { PageHeader } from "~/components/layout/PageHeader";
import { fieldClassName } from "~/components/forms/FieldRenderer";
import { Input } from "~/components/ui/input";
import { useSession } from "~/modules/auth/sessionContext";
import { requestStatusLabel } from "~/modules/requests/requestPresentation";
import { presentLocalizedFailure } from "~/lib/i18n/errors";
import { exportReportPdf, searchReports } from "~/services/reportingService";
import { useSearchParams } from "react-router";
import { ReportFiltersDialog } from "./ReportFilters";
import { buildReportQuery, readReportFilters, writeReportFilters } from "./reportQuery";

export function ReportsPage()
{
    const { t, locale } = useI18n();
    const { generation, user } = useSession();
    const [params, setParams] = useSearchParams();
    const serialized = params.toString();
    const criteria = useMemo(() => buildReportQuery(new URLSearchParams(serialized)), [serialized]);
    const scope = `${generation}:${user?.id ?? ""}:${[...(user?.roles ?? [])].sort().join(",")}:${user?.department?.id ?? ""}:${serialized}`;
    const [attempt, setAttempt] = useState(0);
    const [open, setOpen] = useState(false);
    const [state, setState] = useState<{ scope: string; attempt: number; result?: Awaited<ReturnType<typeof searchReports>>; error?: unknown } | null>(null);
    const [pdfState, setPdfState] = useState<{ scope: string; downloading: boolean; error?: unknown } | null>(null);
    const [term, setTerm] = useState(params.get("search") ?? "");
    const recovered = useRef("");
    const pdfAbortRef = useRef<AbortController | null>(null);
    const pdfAttemptRef = useRef(0);
    useEffect(() => setTerm(params.get("search") ?? ""), [serialized]);
    useEffect(() =>
    {
        setPdfState(null);
        return () =>
        {
            pdfAttemptRef.current += 1;
            pdfAbortRef.current?.abort();
            pdfAbortRef.current = null;
        };
    }, [scope]);
    useEffect(() =>
    {
        if (!criteria.query || !user) return;
        const controller = new AbortController();
        setState((previous) => previous?.scope === scope && previous.attempt === attempt ? null : previous);
        searchReports(criteria.query, controller.signal, generation).then((result) =>
        {
            if (controller.signal.aborted) return;
            const last = Math.max(1, result.pagination.totalPages);
            if (!result.items.length && result.pagination.currentPage > last && recovered.current !== scope)
            {
                const next = new URLSearchParams(serialized);
                if (last === 1) next.delete("page"); else next.set("page", String(last));
                recovered.current = `${generation}:${user.id}:${[...user.roles].sort().join(",")}:${user.department?.id ?? ""}:${next.toString()}`;
                setParams(next, { replace: true });
                return;
            }
            setState({ scope, attempt, result });
        }).catch((error: unknown) =>
{
 if (!controller.signal.aborted) setState({ scope, attempt, error });
});
        return () => controller.abort();
    }, [criteria, generation, scope, serialized, attempt, setParams, user]);
    function update(key: string, value: string)
    {
        const next = new URLSearchParams(serialized);
        if (value) next.set(key, value); else next.delete(key);
        if (key !== "page") next.delete("page");
        setParams(next);
    }
    const current = state?.scope === scope ? state : null;
    const error = current?.error ? presentLocalizedFailure(current.error, t("reports.CouldNotLoadReports"), locale) : null;
    const result = current?.result;
    const reportReady = Boolean(criteria.query && user && result && current?.attempt === attempt && !current.error);
    const currentPdf = pdfState?.scope === scope ? pdfState : null;
    const isDownloadingPdf = currentPdf?.downloading ?? false;
    const presentedPdfError = currentPdf?.error ? presentLocalizedFailure(currentPdf.error, t("reports.CouldNotDownloadPdfReport"), locale) : null;
    const pdfSupportId = currentPdf?.error
        ? (presentedPdfError?.requestId ?? (isApiFailure(currentPdf.error) ? currentPdf.error.requestId : undefined))
        : undefined;
    const filtered = !!(params.get("search") || Object.entries(readReportFilters(params)).some(([key, value]) => key !== "statusCondition" && value));

    async function handleDownloadPdf()
    {
        if (!reportReady || !criteria.query || !user || pdfAbortRef.current !== null)
        {
            return;
        }

        const activeScope = scope;
        const attemptId = ++pdfAttemptRef.current;
        const controller = new AbortController();
        pdfAbortRef.current = controller;
        setPdfState({ scope: activeScope, downloading: true });

        try
        {
            await exportReportPdf(criteria.query, {
                signal: controller.signal,
                expectedGeneration: generation,
            });
            if (controller.signal.aborted || pdfAttemptRef.current !== attemptId)
            {
                return;
            }
            pdfAbortRef.current = null;
            setPdfState({ scope: activeScope, downloading: false });
        }
        catch (downloadError: unknown)
        {
            if (controller.signal.aborted || pdfAttemptRef.current !== attemptId)
            {
                return;
            }
            pdfAbortRef.current = null;
            setPdfState({ scope: activeScope, downloading: false, error: downloadError });
        }
    }

    return <div className="mx-auto max-w-7xl space-y-6"><PageHeader title={t("reports.Reports")} description={t("reports.ExploreRequestTotalsWithinYourAccess")} actions={<><ActionButton type="button" disabled={!reportReady || isDownloadingPdf} aria-busy={isDownloadingPdf ? "true" : undefined} onClick={() => void handleDownloadPdf()}>{isDownloadingPdf ? <Loader2 className="size-4 animate-spin motion-reduce:animate-none" aria-hidden="true" /> : <Download className="size-4" aria-hidden="true" />}<span>{t("reports.DownloadCurrentPageAsPdf")}</span></ActionButton><ActionButton type="button" onClick={() => setAttempt((value) => value + 1)}>{t("reports.RefreshReport")}</ActionButton></>} />
        <div className="flex flex-wrap items-end gap-3 rounded-lg border bg-card p-4">
            <label className="grid gap-1 text-sm">{t("reports.GroupBy")}<select className={fieldClassName} value={params.get("dimension") ?? "STATUS"} onChange={(event) => update("dimension", event.target.value)}>{reportDimensionSchema.options.map((dimension) => <option key={dimension} value={dimension}>{t(`reports.Dimension${dimension.charAt(0) + dimension.slice(1).toLowerCase()}` as "reports.DimensionStatus" | "reports.DimensionType" | "reports.DimensionDepartment" | "reports.DimensionOutcome")}</option>)}</select></label>
            <form className="flex max-w-full min-w-0 flex-wrap items-end gap-2" onSubmit={(event) =>
{
 event.preventDefault(); update("search", term.trim());
}}><label className="grid min-w-0 flex-1 gap-1 text-sm">{t("reports.SearchLabels")}<Input value={term} maxLength={200} onChange={(event) => setTerm(event.target.value)} /></label><ActionButton type="submit">{t("reviews.Search")}</ActionButton></form>
            <ActionButton type="button" onClick={() => setOpen(true)}>{t("reviews.Filters")}</ActionButton><ActionButton type="button" variant="ghost" onClick={() =>
{
 setTerm(""); setParams(new URLSearchParams());
}}>{t("reviews.ClearAll")}</ActionButton>
            <label className="grid gap-1 text-sm">{t("reviews.Sort")}<select className={fieldClassName} value={params.get("sort") ?? "key asc"} onChange={(event) => update("sort", event.target.value)}>{["key asc", "key desc", "label asc", "label desc", "count asc", "count desc"].map((sort) => <option key={sort} value={sort}>{t(({ "key asc": "reports.SortKeyAsc", "key desc": "reports.SortKeyDesc", "label asc": "reports.SortLabelAsc", "label desc": "reports.SortLabelDesc", "count asc": "reports.SortCountAsc", "count desc": "reports.SortCountDesc" } as const)[sort as "key asc"])}</option>)}</select></label>
            <label className="grid gap-1 text-sm">{t("reviews.RowsPerPage")}<select className={fieldClassName} value={params.get("pageSize") ?? "20"} onChange={(event) => update("pageSize", event.target.value)}>{[10, 20, 50, 100].map((size) => <option key={size} value={size}>{size}</option>)}</select></label>
        </div>
        {open && <ReportFiltersDialog filters={readReportFilters(params)} generation={generation} department={user?.department ?? null} onClose={() => setOpen(false)} onApply={(filters) =>
{
 setParams(writeReportFilters(params, filters)); setOpen(false);
}} />}
        {filtered && <div aria-label={t("reports.AppliedFilters")} className="flex max-w-full min-w-0 flex-wrap gap-2 text-sm">{Object.entries(readReportFilters(params)).filter(([key, value]) => key !== "statusCondition" && value).map(([key, value]) => <span className="max-w-full min-w-0 rounded-md border px-2 py-1 wrap-anywhere" key={key}>{key === "typeId" ? t("reports.TypeSelected") : key === "departmentId" ? (value === "ISNULL" ? t("reports.NoDepartment") : value === "ISNOTNULL" ? t("reports.AssignedDepartment") : value === user?.department?.id ? user.department.name : t("reports.SelectedDepartment")) : key === "status" && requestStatusSchema.safeParse(value).success ? `${t("reviews.Status")}: ${t(params.get("statusCondition") === "NOTEQUAL" ? "reports.IsNot" : "reports.Is")} ${requestStatusLabel(requestStatusSchema.parse(value), locale)}` : `${key === "createdFrom" ? t("reports.CreatedFrom") : t("reports.CreatedThrough")}: ${value}`} <button type="button" className="underline" aria-label={t("reports.RemoveFilter", { name: key === "status" ? t("reviews.Status") : key === "typeId" ? t("reports.DimensionType") : key === "departmentId" ? t("reports.Department") : key === "createdFrom" ? t("reports.CreatedFrom") : t("reports.CreatedThrough") })} onClick={() => update(key, "")}>{t("reviews.Remove")}</button></span>)}{params.get("search") && <span className="max-w-full min-w-0 rounded-md border px-2 py-1 wrap-anywhere">{t("reports.Label")}: {params.get("search")} <button type="button" className="underline" onClick={() =>
{
 setTerm(""); update("search", "");
}}>{t("reviews.Remove")}</button></span>}</div>}
        {isDownloadingPdf && <p role="status" aria-live="polite" className="text-sm text-muted-foreground">{t("reports.GeneratingPdf")}</p>}
        {presentedPdfError && <div role="alert" className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-destructive/50 bg-destructive/5 p-4 text-sm"><div className="min-w-0 space-y-1"><p>{presentedPdfError.message}</p>{pdfSupportId && <p className="text-muted-foreground">{t("reviews.SupportId")}: {pdfSupportId}</p>}</div>{!presentedPdfError.terminal && <ActionButton type="button" size="small" disabled={!reportReady || isDownloadingPdf} onClick={() => void handleDownloadPdf()}>{t("reports.RetryPdfDownload")}</ActionButton>}</div>}
        {criteria.error && <p role="alert" className="rounded-lg border p-4">{t(criteria.error)}</p>}
        {!criteria.error && !current && <p role="status">{t("reports.LoadingReport")}</p>}
        {error && <div role="alert" className="rounded-lg border p-4"><p>{error.message}</p>{error.requestId && <p className="text-sm">{t("reviews.SupportId")}: {error.requestId}</p>}{!error.terminal && <ActionButton type="button" onClick={() =>
{
 setState(null); setAttempt((value) => value + 1);
}}>{t("reviews.Retry")}</ActionButton>}</div>}
        {current && current.attempt !== attempt && <p role="status">{t("reports.RefreshingReport")}</p>}
        {result && <div className="space-y-4 rounded-lg border bg-card p-4">{result.items.length ? <div className="overflow-x-auto"><table className="w-full text-left text-sm"><thead><tr className="border-b"><th className="py-2">{t("reports.Group")}</th><th className="py-2 text-right">{t("reports.Requests")}</th><th><span className="sr-only">{t("reports.Actions")}</span></th></tr></thead><tbody>{result.items.map((row) => <tr key={row.key} className="border-b last:border-0"><td className="py-3">{(row.dimension === "STATUS" || row.dimension === "OUTCOME") && requestStatusSchema.safeParse(row.key).success ? requestStatusLabel(requestStatusSchema.parse(row.key), locale) : row.dimension === "DEPARTMENT" && row.key === "UNASSIGNED" ? t("reports.NoDepartment") : row.label}</td><td className="py-3 text-right tabular-nums">{row.count}</td><td className="py-3 text-right">{row.dimension === "DEPARTMENT" && <ActionButton type="button" size="small" onClick={() => update("departmentId", row.key === "UNASSIGNED" ? "ISNULL" : row.key)}>{t("reports.FilterToThisDepartment")}</ActionButton>}</td></tr>)}</tbody></table></div> : <p>{filtered ? t("reports.NoGroupsMatchTheseFilters") : t("reports.NoReportDataAvailable")}</p>}
            <div className="flex flex-wrap items-center justify-between gap-2 text-sm tabular-nums"><span>{t("reports.PageSummary", { count: result.pagination.totalCount, page: result.pagination.currentPage, total: Math.max(1, result.pagination.totalPages) })}</span><div className="flex gap-2"><ActionButton type="button" disabled={!result.pagination.hasPrevious} onClick={() => update("page", String(result.pagination.currentPage - 1))}>{t("reviews.Previous")}</ActionButton><ActionButton type="button" disabled={!result.pagination.hasNext} onClick={() => update("page", String(result.pagination.currentPage + 1))}>{t("reviews.Next")}</ActionButton></div></div></div>}
    </div>;
}
