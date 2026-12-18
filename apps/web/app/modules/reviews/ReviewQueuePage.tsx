import { useScopedState } from "~/lib/useScopedState";
import { UrlParameterNotice } from "~/components/navigation/UrlParameterNotice";
import { dateRangeParams, useRecoverableSearchParams } from "~/components/navigation/useRecoverableSearchParams";
import { CollectionFilterButton, CollectionFilterChips, CollectionFilterEditor } from "~/components/collections/CollectionFilterControls";
import { CollectionSearchField } from "~/components/collections/CollectionSearchField";
import { useI18n } from "~/lib/i18n";
import { formatMessageFailure, type IMessageFailure } from "~/lib/i18n/errors";
import { BulkApprovalPanel } from "./BulkApprovalPanel";
import { useCallback, useSyncExternalStore, useEffect, useRef, useState } from "react";
import { Link } from "react-router";
import { type ApprovalTask, type RequestDetail } from "@workflow/contracts";
import { buildReviewQueueQuery, queuePageSizes, queueQueryKeys } from "./reviewQueueQuery";
import { requestApi } from "~/api/requests";
import { isApiFailure } from "~/api/errors";
import { StatusBadge, OverdueBadge } from "~/components/status/StatusBadge";
import { RequestCollection } from "~/components/collections/RequestCollection";
import { PageHeader } from "~/components/layout/PageHeader";
import { ActionButton as Button } from "~/components/actions/ActionButton";
import { fieldClassName } from "~/components/forms/FieldRenderer";
import { useSession } from "~/modules/auth/sessionContext";
import { requestPriorityLabel } from "~/modules/requests/requestPresentation";
import { formatDueLabel } from "~/modules/reviews/formatDue";
import { searchApprovalTasks } from "~/services/approvalTaskService";

type PageResult = Awaited<ReturnType<typeof searchApprovalTasks>>;
type RetryMode = "none" | "retry" | "reset";
interface IQueueState { key: string; result: PageResult | null; labels: Record<string, RequestDetail>; error: IMessageFailure | null; retry: RetryMode; }



const emptyFilters = { stage: "", due: "", status: "", dueFrom: "", dueTo: "" };
const filterKeys = ["stage", "due", "status", "dueFrom", "dueTo"] as const;

function writeFilters(params: URLSearchParams, filters: typeof emptyFilters)
{
    const next = new URLSearchParams(params);
    for (const name of filterKeys)
    {
        if (filters[name]) next.set(name, filters[name]); else next.delete(name);
    }
    next.delete("page");
    return next;
}

const reviewQueryGroups = ["search", "stage", "due", "status", dateRangeParams("dueFrom", "dueTo"), "sort", "page", "pageSize"] as const;
const parseReviewUrl = (params: URLSearchParams) => buildReviewQueueQuery(params).query ?? null;

export function ReviewQueuePage()
{
    const { t, locale } = useI18n();
    const { status, user, generation } = useSession();
    const eligible = status === "authenticated" && !!user?.roles.includes("REVIEWER");
    const { params, setParams, query, recovered, dismiss } = useRecoverableSearchParams(parseReviewUrl, reviewQueryGroups, `${generation}:${user?.id ?? ""}`, eligible);
    const serialized = params.toString();
    const appliedTerm = (params.get("search") ?? "").trim();
    const filters = { ...emptyFilters };
    for (const name of filterKeys) filters[name] = params.get(name) ?? "";
    const [filtersOpen, setFiltersOpen] = useState(false);
    const orderBy = query?.orderBy ?? "dueAt asc";
    const recovery = useRef("");
    const [draft, setDraft] = useScopedState(appliedTerm, appliedTerm);
    const [attempt, setAttempt] = useState(0);
    useEffect(() =>
    {
        function refresh()
        {
            if (document.visibilityState === "visible") setAttempt((value) => value + 1);
        }
        window.addEventListener("focus", refresh);
        document.addEventListener("visibilitychange", refresh);
        return () =>
        {
            window.removeEventListener("focus", refresh);
            document.removeEventListener("visibilitychange", refresh);
        };
    }, []);
    const [selection, setSelection] = useState<{ key: string; ids: string[] }>({ key: "", ids: [] });
    const retryIds = useRef<{ scope: string; ids: string[] } | null>(null);

    const commitSearch = useCallback((value: string) =>
    {
        const next = value.trim().slice(0, 100);
        if (next === appliedTerm)
        {
            return;
        }
        setParams((previous) =>
        {
            const updated = new URLSearchParams(previous);
            if (next)
            {
                updated.set("search", next);
            }
            else
            {
                updated.delete("search");
            }
            updated.delete("page");
            return updated;
        });
    }, [appliedTerm, setParams]);

    useEffect(() =>
    {
        if (draft === appliedTerm)
        {
            return;
        }
        const timer = setTimeout(() =>
        {
            commitSearch(draft);
        }, 300);
        return () => clearTimeout(timer);
    }, [draft, appliedTerm, commitSearch]);

    const key = `${generation}:${user?.id ?? ""}:${JSON.stringify(query)}:${attempt}`;
    const [state, setState] = useScopedState<IQueueState | null>(key, null);
    useEffect(() =>
    {
        if (!eligible || !query)
        {
            return;
        }
        const controller = new AbortController();
        void searchApprovalTasks(query, controller.signal, generation).then(async (result) =>
        {
            if (controller.signal.aborted)
            {
                return;
            }
            const lastPage = Math.max(1, result.pagination.totalPages);
            if (!result.items.length && query.pageNumber > lastPage && recovery.current !== key)
            {
                recovery.current = key;
                setParams((previous) =>
                {
                    const next = new URLSearchParams(previous);
                    next.set("page", String(lastPage));
                    return next;
                }, { replace: true });
                return;
            }
            setState({ key, result, labels: {}, error: null, retry: "none" });
            if (retryIds.current)
            {
                const ids = retryIds.current.scope === `${generation}:${serialized}` ? retryIds.current.ids : [];
                retryIds.current = null;
                setSelection({ key, ids: result.items.filter((task) => ids.includes(task.id) && task.canCurrentUserDecide && task.status === "ACTIONABLE").slice(0, 25).map((task) => task.id) });
            }
            let nextIndex = 0;
            const worker = async () =>
            {
                while (!controller.signal.aborted && nextIndex < result.items.length)
                {
                    const task = result.items[nextIndex++];
                    if (task === undefined)
                    {
                        continue;
                    }
                    try
                    {
                        const detail = await requestApi.read(task.requestId, controller.signal, generation);
                        if (!controller.signal.aborted)
                        {
                            setState((previous) => !controller.signal.aborted && previous?.key === key && previous.result === result
                                ? { ...previous, labels: { ...previous.labels, [task.id]: detail } }
                                : previous);
                        }
                    }
                    catch
                    {
                        // Keep the fallback when a detail lookup fails.
                    }
                }
            };
            await Promise.all(Array.from({ length: Math.min(4, result.items.length) }, () => worker()));
        }).catch((failure: unknown) =>
        {
            if (controller.signal.aborted)
            {
                return;
            }
            if (isApiFailure(failure) && failure.status === 422)
            {
                setState({ key, result: null, labels: {}, error: { key: "reviews.SomeFiltersCouldNotBeAppliedAdjustThemAndTryAgain", cause: failure }, retry: "reset" });
                return;
            }
            const denied = isApiFailure(failure) && [401, 403, 404].includes(failure.status ?? 0);
            setState({ key, result: null, labels: {}, error: { key: denied ? "reviews.ReviewQueueIsUnavailable" : "reviews.CouldNotLoadReviewsPleaseTryAgain", cause: failure }, retry: denied ? "none" : "retry" });
        });
        return () => controller.abort();
    }, [eligible, generation, key, query, serialized, setParams, setState]);
    const current = eligible && query && draft.trim() === appliedTerm && state?.key === key ? state : null;
    const selectedIds = selection.key === key ? selection.ids : [];
    const selectedTasks = current?.result?.items.filter((task) => selectedIds.includes(task.id) && task.canCurrentUserDecide && task.status === "ACTIONABLE") ?? [];
    const assignmentLabel = (task: ApprovalTask) => task.assignedReviewer.id === user?.id
        ? t("incoming.directAssignment", { name: task.assignedReviewer.displayName })
        : t("incoming.delegatedAssignment", { name: task.assignedReviewer.displayName });
    const checkbox = (task: ApprovalTask) => <input type="checkbox" className="size-4 accent-primary" aria-label={t("bulk.select", { request: current?.labels[task.id]?.requestNumber ?? t("bulk.task"), stage: task.stageNumber })} checked={selectedIds.includes(task.id)} disabled={!current || !task.canCurrentUserDecide || task.status !== "ACTIONABLE" || !selectedIds.includes(task.id) && selectedIds.length >= 25} onChange={() => setSelection({ key, ids: selectedIds.includes(task.id) ? selectedIds.filter((id) => id !== task.id) : [...selectedIds, task.id] })} />;
    const label = (task: ApprovalTask) => current?.labels[task.id];
    const taskLink = (task: ApprovalTask) => <Link className="font-medium text-primary underline-offset-4 hover:underline focus-visible:outline-2" to={`/reviews/${task.id}`}>{label(task)?.requestNumber ?? `${t("reviews.Request")} ${task.requestId}`}</Link>;
    const description = (task: ApprovalTask) =>
    {
        const detail = label(task);
        return detail ? `${detail.title} · ${requestPriorityLabel(detail.priority, locale)}` : t("reviews.RequestDetailsUnavailable");
    };
    const filtered = !!query?.searchTerm || (query?.search.length ?? 0) > 0;
    const isDefaultQuery = queueQueryKeys.every((name) => !params.has(name));
    const retryNow = () =>
    {
        setAttempt((value) => value + 1);
    };
    const handleReset = () =>
    {
        setDraft("");
        if (isDefaultQuery)
        {
            setAttempt((value) => value + 1);
            return;
        }
        setParams((previous) =>
        {
            const updated = new URLSearchParams(previous);
            for (const name of queueQueryKeys) updated.delete(name);
            return updated;
        });
    };
    const update = (name: string, value: string) =>
    {
        setParams((previous) =>
        {
            const next = new URLSearchParams(previous);
            if (value) next.set(name, value); else next.delete(name);
            next.delete("page");
            return next;
        });
    };
    const chips = [
        ...(appliedTerm ? [{ name: "search", label: `${t("reviews.Search")}: ${appliedTerm}` }] : []),
        ...(filters.stage ? [{ name: "stage", label: `${t("reviews.Stage")} ${filters.stage}` }] : []),
        ...(filters.due ? [{ name: "due", label: t("reviews.Overdue") }] : []),
        ...(params.get("status") ? [{ name: "status", label: t("reviews.Actionable") }] : []),
        ...["dueFrom", "dueTo"].flatMap((name) => params.get(name) ? [{ name, label: `${name === "dueFrom" ? t("reviews.DueFrom") : t("reviews.DueThrough")}: ${params.get(name)}` }] : []),
    ];
    const clearFilters = () =>
    {
        const next = writeFilters(params, emptyFilters);
        next.delete("search");
        setDraft("");
        setParams(next);
    };
    const applyPage = (nextPage: number) =>
    {
        setParams((previous) =>
        {
            const updated = new URLSearchParams(previous);
            if (nextPage <= 1)
            {
                updated.delete("page");
            }
            else
            {
                updated.set("page", String(nextPage));
            }
            return updated;
        });
    };
    const onRetry = current?.retry === "reset" ? handleReset : current?.retry === "retry" ? retryNow : undefined;
    return <div className="space-y-6">
        <PageHeader title={t("reviews.MyReviews")} />
        {!eligible && status !== "loading" && status !== "idle" ? <p role="alert">{t("reviews.ReviewQueueIsUnavailable")}</p> : <>
            <UrlParameterNotice visible={recovered} dismiss={dismiss} />
            <section aria-label={t("requests.searchFilters")} className="space-y-4 rounded-lg border bg-card p-4">
                <form className="flex flex-wrap items-end gap-3" onSubmit={(event) =>
                {
                    event.preventDefault();
                    commitSearch(draft);
                }}>
                    <CollectionSearchField label={t("reviews.SearchRequests")} maxLength={100} value={draft} onChange={(event) => setDraft(event.target.value)} />
                    <Button type="submit">{t("reviews.Search")}</Button>
                    <CollectionFilterButton count={chips.filter(({ name }) => name !== "search").length} open={filtersOpen} onOpen={() => setFiltersOpen(true)} />
                    <label className="grid gap-1 text-sm">{t("reviews.Sort")}<select className={fieldClassName} value={orderBy} onChange={(event) => update("sort", event.target.value)}><option value="dueAt asc">{t("reviews.DueDateAscending")}</option><option value="dueAt desc">{t("reviews.DueDateDescending")}</option><option value="stageNumber asc">{t("reviews.StageAscending")}</option><option value="stageNumber desc">{t("reviews.StageDescending")}</option><option value="requestNumber asc">{t("reviews.RequestNumberAscending")}</option><option value="requestNumber desc">{t("reviews.RequestNumberDescending")}</option></select></label>
                </form>
                <CollectionFilterChips onClear={clearFilters} chips={chips.map(({ name, label }) => ({
                    key: name,
                    label,
                    onRemove: () =>
                    {
                        if (name === "search") setDraft("");
                        update(name, "");
                    },
                }))} />
            </section>
            {filtersOpen && <CollectionFilterEditor value={filters} empty={emptyFilters} onClose={() => setFiltersOpen(false)}
                validate={(value) => buildReviewQueueQuery(writeFilters(new URLSearchParams(), value)).error === undefined ? undefined :
                    value.dueFrom || value.dueTo ? t("reviews.InvalidDates") : t("reviews.InvalidFilters")}
                onApply={(value) =>
                {
                    setParams(writeFilters(params, value));
                    setFiltersOpen(false);
                }}>
                {(value, setValue) => <>
                    <label className="grid gap-1 text-sm">{t("reviews.Stage")}<select className={fieldClassName} value={value.stage} onChange={(event) => setValue({ ...value, stage: event.target.value })}><option value="">{t("reviews.AllStages")}</option><option value="1">{t("reviews.Stage1")}</option><option value="2">{t("reviews.Stage2")}</option></select></label>
                    <label className="grid gap-1 text-sm">{t("reviews.Due")}<select className={fieldClassName} value={value.due} onChange={(event) => setValue({ ...value, due: event.target.value })}><option value="">{t("reviews.AllTasks")}</option><option value="overdue">{t("reviews.Overdue")}</option></select></label>
                    <label className="grid gap-1 text-sm">{t("reviews.TaskStatus")}<select className={fieldClassName} value={value.status} onChange={(event) => setValue({ ...value, status: event.target.value })}><option value="">{t("reviews.AllCurrentTasks")}</option><option value="ACTIONABLE">{t("reviews.Actionable")}</option></select></label>
                    <label className="grid min-w-0 gap-1 text-sm">{t("reviews.DueFromBangkok")}<input type="date" className={fieldClassName} value={value.dueFrom} onChange={(event) => setValue({ ...value, dueFrom: event.target.value })} /></label>
                    <label className="grid min-w-0 gap-1 text-sm">{t("reviews.DueThroughBangkok")}<input type="date" className={fieldClassName} value={value.dueTo} onChange={(event) => setValue({ ...value, dueTo: event.target.value })} /></label>
                </>}
            </CollectionFilterEditor>}
            <BulkApprovalPanel key={JSON.stringify([generation, user?.id])} tasks={selectedTasks} labels={Object.fromEntries((current?.result?.items ?? []).map((task) => [task.id, label(task)?.requestNumber ?? t("bulk.task")]))} onComplete={() =>
{
 setSelection({ key: "", ids: [] }); setAttempt((value) => value + 1);
}} onRetry={(ids) =>
{
 retryIds.current = { scope: `${generation}:${serialized}`, ids }; setAttempt((value) => value + 1);
}} />
            {query && <RequestCollection items={current?.result?.items ?? []} pagination={current?.result?.pagination ?? null} loading={!current || (!current.result && !current.error)} error={formatMessageFailure(current?.error, locale)} columns={[t("incoming.select"), t("reviews.Request"), t("reviews.Stage"), t("reviews.Status"), t("reviews.AssignedReviewer"), t("reviews.Due")]} loadingMessage={t("reviews.LoadingReviews")} emptyMessage={filtered ? t("reviews.NoReviewsMatchYourFilters") : t("reviews.NoReviewsAssigned")} onRetry={onRetry} emptyAction={filtered ? <Button onClick={clearFilters}>{t("reviews.ResetFilters")}</Button> : undefined} mobileSortHeader sort={{ orderBy, fields: { [t("reviews.Request")]: "requestNumber", [t("reviews.Stage")]: "stageNumber", [t("reviews.Due")]: "dueAt" }, onChange: (value) => update("sort", value) }} pageSize={{ value: query?.pageSize ?? 20, options: queuePageSizes, onChange: (value) => update("pageSize", value) }} onPageChange={applyPage} renderDesktopRow={(task) => <><td className="p-3">{checkbox(task)}</td><td className="p-3">{taskLink(task)}<div>{description(task)}</div></td><td className="p-3">{task.stageNumber}</td><td className="p-3"><StatusBadge status={task.status} /></td><td className="p-3">{assignmentLabel(task)}</td><td className="p-3">{formatDueLabel(task, locale)} {task.status === "ACTIONABLE" && task.dueAt && <TaskDeadline dueAt={task.dueAt} />}</td></>} renderMobileCard={(task) => <div className="space-y-1 wrap-anywhere"><label className="flex items-center gap-2">{checkbox(task)}<span>{t("incoming.selectTask")}</span></label>{taskLink(task)}<p>{description(task)}</p><p>{t("reviews.Stage")} {task.stageNumber} · <StatusBadge status={task.status} /></p><p>{assignmentLabel(task)}</p><p>{formatDueLabel(task, locale)} {task.status === "ACTIONABLE" && task.dueAt && <TaskDeadline dueAt={task.dueAt} />}</p></div>} />}
        </>}
    </div>;
}

interface ITaskDeadlineProps
{
    dueAt: string;
}

function TaskDeadline({ dueAt }: ITaskDeadlineProps)
{
    const deadline = Date.parse(dueAt);
    const subscribe = useCallback((notify: () => void) =>
    {
        let timer: number | undefined;
        function schedule()
        {
            const remaining = deadline - Date.now();
            if (remaining > 0)
            {
                timer = window.setTimeout(schedule, Math.min(remaining, 2147483647));
            }
            else
            {
                notify();
            }
        }
        schedule();
        return () => window.clearTimeout(timer);
    }, [deadline]);
    const overdue = useSyncExternalStore(subscribe, () => deadline <= Date.now(), () => false);
    return overdue ? <OverdueBadge /> : null;
}
