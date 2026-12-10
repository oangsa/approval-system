import { FeedbackNotice } from "~/components/feedback/FeedbackNotice";
import { UrlParameterNotice } from "~/components/navigation/UrlParameterNotice";
import { dateRangeParams, useRecoverableSearchParams } from "~/components/navigation/useRecoverableSearchParams";
import { useI18n } from "~/lib/i18n";
import { useEffect, useRef, useState } from "react";
import { Download, Loader2 } from "lucide-react";
import { reportDimensionSchema, requestStatusSchema, type ReportAggregateRow } from "@workflow/contracts";
import { isApiFailure } from "~/api/errors";
import { ActionButton } from "~/components/actions/ActionButton";
import { PageHeader } from "~/components/layout/PageHeader";
import { fieldClassName } from "~/components/forms/FieldRenderer";
import { CollectionSearchField } from "~/components/collections/CollectionSearchField";
import { CollectionFilterButton, CollectionFilterChips } from "~/components/collections/CollectionFilterControls";
import { RequestCollection } from "~/components/collections/RequestCollection";
import { useSession } from "~/modules/auth/sessionContext";
import { requestStatusLabel } from "~/modules/requests/requestPresentation";
import { presentLocalizedFailure } from "~/lib/i18n/errors";
import { exportReportPdf, searchReports } from "~/services/reportingService";
import { ReportFiltersDialog } from "./ReportFilters";
import { buildReportQuery, emptyReportFilters, readReportFilters, writeReportFilters } from "./reportQuery";

const reportQueryGroups = ["dimension", "page", "pageSize", "sort", "search", "typeId", "departmentId",
    ["status", "statusCondition"], dateRangeParams("createdFrom", "createdTo")] as const;
const parseReportUrl = (params: URLSearchParams) => buildReportQuery(params).query ?? null;

export function ReportsPage()
{
    const { t, locale } = useI18n();
    const { generation, user } = useSession();
    const { params, setParams, query, recovered: urlRecovered, dismiss } = useRecoverableSearchParams(parseReportUrl, reportQueryGroups, `${generation}:${user?.id ?? ""}`, !!user);
    const serialized = params.toString();
    const labelLocale = query?.orderBy.startsWith("label ") ? locale : undefined;
    const scopePrefix = `${generation}:${user?.id ?? ""}:${[...(user?.roles ?? [])].sort().join(",")}:${user?.department?.id ?? ""}:${labelLocale ?? ""}:`;
    const scope = scopePrefix + serialized;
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
        if (!query || !user) return;
        const controller = new AbortController();
        setState((previous) => previous?.scope === scope && previous.attempt === attempt ? null : previous);
        searchReports(query, controller.signal, generation, labelLocale).then((result) =>
        {
            if (controller.signal.aborted) return;
            const last = Math.max(1, result.pagination.totalPages);
            if (!result.items.length && result.pagination.currentPage > last && recovered.current !== scope)
            {
                const next = new URLSearchParams(serialized);
                if (last === 1) next.delete("page"); else next.set("page", String(last));
                recovered.current = scopePrefix + next.toString();
                setParams(next, { replace: true });
                return;
            }
            setState({ scope, attempt, result });
        }).catch((error: unknown) =>
{
 if (!controller.signal.aborted) setState({ scope, attempt, error });
});
        return () => controller.abort();
    }, [query, generation, scope, scopePrefix, serialized, attempt, setParams, user, labelLocale]);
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
    const reportReady = Boolean(query && user && result && current?.attempt === attempt && !current.error);
    const currentPdf = pdfState?.scope === scope ? pdfState : null;
    const isDownloadingPdf = currentPdf?.downloading ?? false;
    const presentedPdfError = currentPdf?.error ? presentLocalizedFailure(currentPdf.error, t("reports.CouldNotDownloadPdfReport"), locale) : null;
    const pdfSupportId = currentPdf?.error
        ? (presentedPdfError?.requestId ?? (isApiFailure(currentPdf.error) ? currentPdf.error.requestId : undefined))
        : undefined;
    const filters = readReportFilters(params);
    const appliedTerm = params.get("search")?.trim() ?? "";
    const chips = [
        { key: "typeId", label: filters.typeId && t("reports.TypeSelected") },
        { key: "departmentId", label: filters.departmentId && (
            filters.departmentId === "ISNULL" ? t("reports.NoDepartment")
                : filters.departmentId === "ISNOTNULL" ? t("reports.AssignedDepartment")
                    : filters.departmentId === user?.department?.id ? user.department.name : t("reports.SelectedDepartment")
        ) },
        { key: "status", label: filters.status && (requestStatusSchema.safeParse(filters.status).success
            ? `${t("reviews.Status")}: ${t(filters.statusCondition === "NOTEQUAL" ? "reports.IsNot" : "reports.Is")} ${requestStatusLabel(requestStatusSchema.parse(filters.status), locale)}`
            : t("reviews.Status")) },
        { key: "createdFrom", label: filters.createdFrom && `${t("reports.CreatedFrom")}: ${filters.createdFrom}` },
        { key: "createdTo", label: filters.createdTo && `${t("reports.CreatedThrough")}: ${filters.createdTo}` },
    ].filter(({ label }) => label);
    const pageSize = query?.pageSize ?? 20;
    const pageSizes = [...new Set([10, 20, 50, 100, pageSize])].sort((a, b) => a - b);

    function groupLabel(row: ReportAggregateRow)
    {
        const status = requestStatusSchema.safeParse(row.key);
        if ((row.dimension === "STATUS" || row.dimension === "OUTCOME") && status.success)
        {
            return requestStatusLabel(status.data, locale);
        }
        return row.dimension === "DEPARTMENT" && row.key === "UNASSIGNED" ? t("reports.NoDepartment") : row.label;
    }

    function departmentAction(row: ReportAggregateRow)
    {
        return row.dimension === "DEPARTMENT" && <ActionButton type="button" size="small" onClick={() => update("departmentId", row.key === "UNASSIGNED" ? "ISNULL" : row.key)}>
            {t("reports.FilterToThisDepartment")}
        </ActionButton>;
    }

    async function handleDownloadPdf()
    {
        if (!reportReady || !query || !user || pdfAbortRef.current !== null)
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
            await exportReportPdf(query, {
                signal: controller.signal,
                expectedGeneration: generation,
                labelLocale,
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
        <UrlParameterNotice visible={urlRecovered} dismiss={dismiss} />
        <section aria-label={t("requests.searchFilters")} className="space-y-4 rounded-lg border bg-card p-4">
            <form className="flex flex-wrap items-end gap-3" onSubmit={(event) =>
            {
                event.preventDefault();
                update("search", term.trim());
            }}>
                <CollectionSearchField label={t("reports.SearchLabels")} value={term} maxLength={200} onChange={(event) => setTerm(event.target.value)} />
                <ActionButton type="submit">{t("reviews.Search")}</ActionButton>
                <CollectionFilterButton count={chips.length} open={open} onOpen={() => setOpen(true)} />
                <label className="grid gap-1 text-sm">{t("reports.GroupBy")}<select className={fieldClassName} value={params.get("dimension") ?? "STATUS"} onChange={(event) => update("dimension", event.target.value)}>{reportDimensionSchema.options.map((dimension) => <option key={dimension} value={dimension}>{t(`reports.Dimension${dimension.charAt(0) + dimension.slice(1).toLowerCase()}` as "reports.DimensionStatus" | "reports.DimensionType" | "reports.DimensionDepartment" | "reports.DimensionOutcome")}</option>)}</select></label>
                <label className="grid gap-1 text-sm">{t("reviews.Sort")}<select className={fieldClassName} value={params.get("sort") ?? "key asc"} onChange={(event) => update("sort", event.target.value)}>{["key asc", "key desc", "label asc", "label desc", "count asc", "count desc"].map((sort) => <option key={sort} value={sort}>{t(({ "key asc": "reports.SortKeyAsc", "key desc": "reports.SortKeyDesc", "label asc": "reports.SortLabelAsc", "label desc": "reports.SortLabelDesc", "count asc": "reports.SortCountAsc", "count desc": "reports.SortCountDesc" } as const)[sort as "key asc"])}</option>)}</select></label>
            </form>
            <CollectionFilterChips onClear={() =>
            {
                const next = writeReportFilters(params, emptyReportFilters);
                next.delete("search");
                setTerm("");
                setParams(next);
            }} chips={[
                ...chips.map((chip) => ({ ...chip, onRemove: () => update(chip.key, "") })),
                ...(appliedTerm ? [{ key: "search", label: `${t("reports.Label")}: ${appliedTerm}`, onRemove: () =>
                {
                    setTerm("");
                    update("search", "");
                } }] : []),
            ]} />
        </section>
        {open && <ReportFiltersDialog filters={filters} generation={generation} department={user?.department ?? null} onClose={() => setOpen(false)} onApply={(value) =>
        {
            setParams(writeReportFilters(params, value));
            setOpen(false);
        }} />}
        {isDownloadingPdf && <p role="status" aria-live="polite" className="text-sm text-muted-foreground">{t("reports.GeneratingPdf")}</p>}
        {presentedPdfError && <FeedbackNotice tone="error"><div className="min-w-0 space-y-1"><p>{presentedPdfError.message}</p>{pdfSupportId && <p className="text-muted-foreground">{t("reviews.SupportId")}: {pdfSupportId}</p>}</div>{!presentedPdfError.terminal && <ActionButton type="button" size="small" disabled={!reportReady || isDownloadingPdf} onClick={() => void handleDownloadPdf()}>{t("reports.RetryPdfDownload")}</ActionButton>}</FeedbackNotice>}
        {query && <RequestCollection
            items={result?.items.map((row) => ({ id: row.key, ...row })) ?? []}
            pagination={result?.pagination ?? null}
            loading={!current}
            refreshing={!!current && current.attempt !== attempt}
            loadingMessage={t("reports.LoadingReport")}
            emptyMessage={chips.length || appliedTerm ? t("reports.NoGroupsMatchTheseFilters") : t("reports.NoReportDataAvailable")}
            error={error?.message ?? ""}
            requestId={error?.requestId}
            onRetry={error?.terminal ? undefined : () =>
            {
                setState(null);
                setAttempt((value) => value + 1);
            }}
            columns={[t("reports.Group"), t("reports.Requests"), t("reports.Actions")]}
            pageSize={{ value: pageSize, options: pageSizes, onChange: (value) => update("pageSize", value) }}
            onPageChange={(page) => update("page", String(page))}
            renderDesktopRow={(row) => <>
                <td className="max-w-sm p-3 wrap-anywhere">{groupLabel(row)}</td>
                <td className="p-3 text-right tabular-nums">{row.count}</td>
                <td className="p-3">{departmentAction(row)}</td>
            </>}
            renderMobileCard={(row) => <div className="space-y-2 wrap-anywhere">
                <p className="font-medium">{groupLabel(row)}</p>
                <p className="text-sm tabular-nums">{t("reports.Requests")}: {row.count}</p>
                {departmentAction(row)}
            </div>}
        />}
    </div>;
}
