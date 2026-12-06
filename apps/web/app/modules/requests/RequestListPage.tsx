import { useI18n } from "~/lib/i18n";
import { presentLocalizedFailure } from "~/lib/i18n/errors";
import { formatInstantBangkok } from "~/lib/i18n/formatters";
import { resolveLocalizedText } from "@workflow/contracts";
import { useEffect, useMemo, useRef, useState } from "react";
import { Link, useSearchParams } from "react-router";
import { Filter, Plus, Search, X } from "lucide-react";
import type { RequestSummary } from "@workflow/contracts";
import { searchRequests } from "~/services/requestService";
import { RequestCollection } from "~/components/collections/RequestCollection";
import type { IRequestCollectionProps } from "~/components/collections/RequestCollection";
import { ActionButton, actionStyles } from "~/components/actions/ActionButton";
import { PageHeader } from "~/components/layout/PageHeader";
import { fieldClassName } from "~/components/forms/FieldRenderer";
import { Input } from "~/components/ui/input";
import { useSession } from "~/modules/auth/sessionContext";
import { RequestOwnerActions } from "./RequestOwnerActions";
import { RequestStatus } from "./RequestResult";
import { PriorityBadge } from "~/components/status/PriorityBadge";
import { requestPriorityLabel, requestStatusLabel, requestTypeLabel } from "./requestPresentation";
import { useRequestTypeSelection } from "./useRequestTypeSelection";
import { RequestFiltersDialog } from "./RequestFiltersDialog";
import { buildRequestQuery, localizeRequestFilterFailure, emptyRequestFilters, pageSizes, readRequestFilters, requestDateRanges, requestSorts, writeRequestFilters, type RequestFilters } from "./requestListQuery";

export function RequestListPage()
{
    const { t } = useI18n();
    const { generation, user } = useSession();
    if (!user?.roles.includes("REQUESTER")) return <div className="mx-auto max-w-6xl space-y-6"><div role="alert" className="space-y-3 rounded-lg border bg-card p-6"><p>{t("requests.listDenied")}</p><Link className="rounded-md bg-primary px-4 py-2 text-primary-foreground" to="/dashboard">{t("requests.dashboard")}</Link></div></div>;
    return <RequesterListContent key={`${generation}:${user.id}`} generation={generation} userId={user.id} />;
}

interface IRequesterListContentProps
{
    generation: number;
    userId: string;
}

function RequesterListContent({ generation, userId }: IRequesterListContentProps)
{
    const { t, locale } = useI18n();
    const [params, setParams] = useSearchParams();
    const serialized = params.toString();
    const criteria = useMemo(() => buildRequestQuery(new URLSearchParams(serialized)), [serialized]);
    const filters = readRequestFilters(params);
    const typeState = useRequestTypeSelection(criteria.query ? filters.typeId : "", generation);
    const term = (params.get("search") ?? "").trim();
    const [input, setInput] = useState(term);
    const [dialogOpen, setDialogOpen] = useState(false);
    const [attempt, setAttempt] = useState(0);
    const scope = `${generation}:${userId}:${serialized}`;
    const recoveryScope = useRef("");
    const searchInput = useRef<HTMLInputElement>(null);
    const [result, setResult] = useState<{ scope: string; items: RequestSummary[]; pagination: NonNullable<IRequestCollectionProps<RequestSummary>["pagination"]> } | null>(null);
    const [error, setError] = useState<{ scope: string; failure: unknown } | null>(null);
    function update(key: string, value: string)
    {
        setParams((current) =>
        {
            const next = new URLSearchParams(current);
            if (value) next.set(key, value); else next.delete(key);
            if (key !== "page") next.delete("page");
            return next;
        });
    }
    useEffect(() => setInput(term), [term]);
    useEffect(() =>
    {
        if (input.trim() === term) return;
        const timer = setTimeout(() => setParams((current) =>
        {
            const next = new URLSearchParams(current);
            const normalized = input.trim();
            if (normalized === (next.get("search") ?? "").trim()) return current;
            if (normalized) next.set("search", normalized); else next.delete("search");
            next.delete("page");
            return next;
        }, { replace: true }), 300);
        return () => clearTimeout(timer);
    }, [input, term, setParams]);
    useEffect(() =>
    {
        if (!criteria.query) return;
        const controller = new AbortController();
        setError(null);
        searchRequests(criteria.query, controller.signal, generation).then((data) =>
        {
            if (controller.signal.aborted) return;
            const lastPage = Math.max(1, data.pagination.totalPages);
            if (!data.items.length && data.pagination.currentPage > lastPage && recoveryScope.current !== scope)
            {
                const next = new URLSearchParams(serialized);
                if (lastPage === 1) next.delete("page"); else next.set("page", String(lastPage));
                recoveryScope.current = `${generation}:${userId}:${next.toString()}`;
                setParams(next, { replace: true });
                return;
            }
            setResult({ scope, ...data });
        }).catch((failure: unknown) =>
        {
            if (!controller.signal.aborted) setError({ scope, failure });
        });
        return () => controller.abort();
    }, [criteria, scope, attempt, generation, userId, serialized, setParams]);
    const visible = !criteria.error && result?.scope === scope && input.trim() === term ? result : null;
    const visibleError = error?.scope === scope && input.trim() === term ? presentLocalizedFailure(error.failure, t("requests.loadListError"), locale) : null;
    function clearFilters()
    {
        const next = writeRequestFilters(params, { ...emptyRequestFilters });
        next.delete("search");
        // Also recover malformed URL controls without discarding valid presentation choices.
        if (!requestSorts.some((sort) => sort === next.get("sort"))) next.delete("sort");
        if (!pageSizes.some((size) => String(size) === next.get("pageSize"))) next.delete("pageSize");
        setInput("");
        setParams(next);
    }
    const chips: { key: keyof RequestFilters; label: string; remove: (keyof RequestFilters)[] }[] = [];
    const statusFilter = criteria.query?.search.find((filter) => filter.name === "status");
    if (statusFilter && statusFilter.name === "status") chips.push({ key: "status", label: `${t("requests.status")} ${statusFilter.condition === "NOTEQUAL" ? t("requests.isNot") : t("requests.is")} ${requestStatusLabel(statusFilter.value, locale)}`, remove: ["status", "statusCondition"] });
    const priorityFilter = criteria.query?.search.find((filter) => filter.name === "priority");
    if (priorityFilter && priorityFilter.name === "priority") chips.push({ key: "priority", label: `${t("requests.priority")}: ${requestPriorityLabel(priorityFilter.value, locale)}`, remove: ["priority"] });
    if (filters.typeId) chips.push({ key: "typeId", label: typeState.selection ? `${t("requests.type")}: ${resolveLocalizedText(typeState.selection.name, locale)} (${typeState.selection.code})` : typeState.failure ? t("requests.typeUnavailable") : t("requests.loadingType"), remove: ["typeId"] });
    for (const [, , from, to] of requestDateRanges)
    {
        if (filters[from] || filters[to]) chips.push({ key: from, label: `${from === "createdFrom" ? t("requests.created") : from === "updatedFrom" ? t("requests.updated") : t("requests.submitted")}: ${filters[from] || t("requests.anyDate")} – ${filters[to] || t("requests.anyDate")}`, remove: [from, to] });
    }
    if (filters.submitted) chips.push({ key: "submitted", label: filters.submitted === "yes" ? t("requests.submitted") : t("requests.notSubmitted"), remove: ["submitted"] });
    for (const [label, key, condition] of [[t("requests.numberShort"), "number", "numberCondition"], [t("requests.title"), "title", "titleCondition"]] as const)
    {
        if (filters[key].trim()) chips.push({ key, label: `${label} ${filters[condition] === "EQUAL" ? t("requests.equals") : filters[condition] === "STARTWITH" ? t("requests.startsWith") : filters[condition] === "ENDWITH" ? t("requests.endsWith") : t("requests.contains")} ${filters[key]}`, remove: [key, condition] });
    }
    const filtered = !!term || chips.length > 0;
    function link(item: RequestSummary)
    {
        return <Link className="inline-block max-w-full rounded-sm font-medium text-foreground underline-offset-4 wrap-anywhere hover:underline focus-visible:outline-2 focus-visible:outline-ring" to={`/requests/${item.id}`} state={{ requestListSearch: serialized }}>{item.title || t("requests.untitled")}</Link>;
    }
    const dateLabel = (item: RequestSummary) => formatInstantBangkok(item.updatedAt, locale);
    return <div className="mx-auto max-w-7xl space-y-6">
        <PageHeader title={t("requests.myRequests")} description={t("requests.listDescription")} actions={<Link className={actionStyles({ variant: "primary" })} to="/requests/new"><Plus aria-hidden="true" className="size-4" />{t("requests.newRequest")}</Link>} />
        <section aria-label={t("requests.searchFilters")} className="space-y-4 rounded-lg border bg-card p-4">
            <div className="flex flex-wrap items-end gap-3">
                <div className="grid min-w-0 flex-1 basis-48 gap-1.5 text-sm font-medium">
                    <label htmlFor="request-list-search">{t("requests.search")}</label>
                    <span className="relative">
                        <Search aria-hidden="true" className="pointer-events-none absolute left-3 top-3.5 size-4 text-muted-foreground" />
                        <Input ref={searchInput} id="request-list-search" className="min-h-11 pl-9" value={input} maxLength={100} onChange={(event) => setInput(event.target.value)} placeholder={t("requests.searchPlaceholder")} />
                    </span>
                </div>
                <ActionButton type="button" aria-haspopup="dialog" aria-expanded={dialogOpen} onClick={() => setDialogOpen(true)}>
                    <Filter aria-hidden="true" className="size-4" />{t("requests.filters")}{chips.length > 0 && <span className="rounded bg-secondary px-1.5 text-xs">{chips.length}</span>}
                </ActionButton>
            </div>
            {filtered && <div className="flex flex-wrap items-center gap-2 border-t pt-4">{term && <ActionButton type="button" size="small" className="max-w-full bg-muted/40" aria-label={t("requests.removeSearch")} onClick={() =>
            {
                setInput("");
                update("search", "");
            }}><span className="truncate">{t("requests.search")}: {term}</span><X aria-hidden="true" className="size-3 shrink-0" /></ActionButton>}{chips.map((chip) => <ActionButton key={chip.key} type="button" size="small" className="max-w-full bg-muted/40" aria-label={t("requests.remove", { label: chip.label })} onClick={() =>
            {
                const next = { ...filters };
                for (const key of chip.remove) next[key] = emptyRequestFilters[key];
                setParams(writeRequestFilters(params, next));
            }}><span className="truncate">{chip.label}</span><X aria-hidden="true" className="size-3 shrink-0" /></ActionButton>)}<ActionButton type="button" variant="ghost" size="small" className="underline underline-offset-4" onClick={clearFilters}>{t("requests.clearAll")}</ActionButton></div>}
            {typeState.failure && <div role="status" className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground"><p>{typeState.failure.message}</p>{typeState.failure.requestId && <p>{t("collection.requestId")} <span className="select-all">{typeState.failure.requestId}</span></p>}{!typeState.failure.terminal && <ActionButton size="small" type="button" onClick={typeState.retry}>{t("requests.retryType")}</ActionButton>}</div>}
        </section>
        {dialogOpen && <RequestFiltersDialog filters={filters} generation={generation} selectedType={typeState.selection} onResolveType={typeState.remember} onClose={() => setDialogOpen(false)} onApply={(draft) =>
        {
            setParams(writeRequestFilters(params, draft));
            setDialogOpen(false);
        }} />}
        {criteria.error ? <div role="alert" className="space-y-3 rounded-lg border p-6"><p>{localizeRequestFilterFailure(criteria, locale)}</p><ActionButton type="button" className="min-h-11 border px-4" onClick={clearFilters}>{t("requests.clearInvalid")}</ActionButton></div> : <RequestCollection items={visible?.items ?? []} pagination={visible?.pagination ?? null} loading={!visible && !visibleError} error={visibleError?.message ?? ""} requestId={visibleError?.requestId} onRetry={visibleError?.terminal ? undefined : () => setAttempt((value) => value + 1)} emptyMessage={filtered ? t("requests.noMatches") : t("requests.noRequests")} emptyAction={filtered ? <ActionButton type="button" className="min-h-11 border px-4 hover:bg-secondary" onClick={clearFilters}>{t("requests.clearFilters")}</ActionButton> : <p className="text-sm text-muted-foreground">{t("requests.startFirst")}</p>} columns={[t("requests.request"), t("requests.numberShort"), t("requests.type"), t("requests.priority"), t("requests.department"), t("requests.status"), t("requests.updated"), t("requests.actions")]} mobileSortHeader sort={{ orderBy: criteria.query!.orderBy, fields: { [t("requests.request")]: "title", [t("requests.numberShort")]: "requestNumber", [t("requests.updated")]: "updatedAt" }, onChange: (sort) => update("sort", sort) }} paginationOptions={<div className="flex flex-wrap items-center gap-2">
            <label htmlFor="request-list-size" className="text-muted-foreground">{t("requests.rowsPerPage")}</label>
            <select id="request-list-size" className={`${fieldClassName} min-h-11 w-auto`} value={criteria.query!.pageSize} onChange={(event) => update("pageSize", event.target.value)}>
                {pageSizes.map((value) => <option key={value} value={value}>{value}</option>)}
            </select>
        </div>} onPageChange={(next) => update("page", String(next))} renderDesktopRow={(item) => <><td className="max-w-sm p-3">{link(item)}</td><td className="whitespace-nowrap p-3 text-muted-foreground">{item.requestNumber ?? t("requests.draft")}</td><td className="p-3">{requestTypeLabel(item.typeCode)}</td><td className="p-3"><PriorityBadge priority={item.priority} /></td><td className="p-3">{item.department?.name ?? t("requests.noDepartment")}</td><td className="p-3"><RequestStatus status={item.status} /></td><td className="whitespace-nowrap p-3 text-muted-foreground">{dateLabel(item)}</td><td className="p-3"><RequestOwnerActions key={`${scope}:${item.id}`} detail={item} onChanged={() => setAttempt((value) => value + 1)} onUnavailable={() => setAttempt((value) => value + 1)} onFocusFallback={() => searchInput.current?.focus()} /></td></>} renderMobileCard={(item) => <div className="space-y-3"><div className="flex flex-wrap items-center justify-between gap-2"><p className="text-xs font-medium text-muted-foreground">{item.requestNumber ?? t("requests.draft")}</p><RequestStatus status={item.status} /></div>{link(item)}<p className="text-sm">{requestTypeLabel(item.typeCode)}</p><p className="text-sm text-muted-foreground">{requestPriorityLabel(item.priority, locale)} · {item.department?.name ?? t("requests.noDepartment")}</p><p className="border-t pt-3 text-xs text-muted-foreground">{t("requests.updatedAt", { date: dateLabel(item) })}</p><RequestOwnerActions key={`${scope}:${item.id}`} detail={item} onChanged={() => setAttempt((value) => value + 1)} onUnavailable={() => setAttempt((value) => value + 1)} onFocusFallback={() => searchInput.current?.focus()} /></div>} />}
    </div>;
}
