import { useScopedState } from "~/lib/useScopedState";
import { UrlParameterNotice } from "~/components/navigation/UrlParameterNotice";
import { useRecoverableSearchParams } from "~/components/navigation/useRecoverableSearchParams";
import { CollectionSearchField } from "~/components/collections/CollectionSearchField";
import { formatInstantBangkok } from "~/lib/i18n/formatters";
import { useI18n } from "~/lib/i18n";
import { formatMessageFailure, type IMessageFailure } from "~/lib/i18n/errors";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { useLocation, useNavigationType } from "react-router";
import { AlertTriangle } from "lucide-react";
import type { AdminApprovalTaskSummary, DelegationCandidate } from "@workflow/contracts";
import { ActionButton } from "~/components/actions/ActionButton";
import { RequestCollection } from "~/components/collections/RequestCollection";
import { PageHeader } from "~/components/layout/PageHeader";
import { useSession } from "~/modules/auth/sessionContext";
import { ReviewerPicker } from "~/modules/delegations/ReviewerPicker";
import { searchAdminTasks } from "~/services/reviewerManagementService";
import { adminTaskQueryGroups, parseAdminTaskUrl } from "./adminTaskQuery";
import { ReassignDialog } from "./ReassignDialog";

const maxSearchPage = 10000;
const maxPageCorrections = 2;
const sortLabels = {
    "dueAt asc": "reviews.DueDateAscending",
    "dueAt desc": "reviews.DueDateDescending",
    "updatedAt asc": "incoming.updatedAscending",
    "updatedAt desc": "incoming.updatedDescending",
    "createdAt asc": "incoming.createdAscending",
    "createdAt desc": "incoming.createdDescending",
    "requestNumber asc": "reviews.RequestNumberAscending",
    "requestNumber desc": "reviews.RequestNumberDescending",
} as const;

interface IPageCorrections
{
    key: string;
    count: number;
    expectedRoute: string | null;
}

interface IEscalationsPageProps
{
    navigationPending: boolean;
}

export function EscalationsPage({ navigationPending }: IEscalationsPageProps)
{
    const { t, locale } = useI18n();
    const { user, generation } = useSession();
    const admin = !!user?.roles.includes("ADMINISTRATOR");
    const { params, setParams, query, recovered, dismiss } = useRecoverableSearchParams(parseAdminTaskUrl, adminTaskQueryGroups, `${generation}:${user?.id ?? ""}`, admin && !navigationPending, true);
    const { key: locationKey } = useLocation();
    const navigationType = useNavigationType();
    const serialized = params.toString();
    const [refresh, setRefresh] = useState(0);
    const operation = `${generation}:${refresh}`;
    const routeKey = `${operation}:${serialized}`;
    const key = `${locationKey}:${routeKey}`;
    const [state, setState] = useState<{ key: string; data: Awaited<ReturnType<typeof searchAdminTasks>> | null; error: IMessageFailure | null } | null>(null);
    const corrections = useRef<IPageCorrections | null>(null);
    const activeController = useRef<AbortController | null>(null);
    const committed = useRef({ key, admin, navigationPending });
    // Invalidate continuations during the commit, before passive cleanup can run.
    useLayoutEffect(() =>
    {
        committed.current = { key, admin, navigationPending };
        activeController.current?.abort();
        return () => activeController.current?.abort();
    }, [key, admin, navigationPending]);
    const [reviewer, setReviewer] = useState<DelegationCandidate | null>(null);
    const loadScope = JSON.stringify([locationKey, serialized]);
    const [term, setTerm] = useScopedState(loadScope, params.get("search") ?? "");
    const [selected, setSelected] = useScopedState<AdminApprovalTaskSummary | null>(loadScope, null);
    useEffect(() =>
    {
        if (!admin)
        {
            corrections.current = null;
            return;
        }

        if (navigationPending || !query) return;

        const previous = corrections.current;
        // Only an automatic replacement continues the correction budget. Back and Forward start a new search.
        const navigation = previous?.key === key ? previous : {
            key,
            count: navigationType === "REPLACE" && previous?.expectedRoute === routeKey ? previous.count : 0,
            expectedRoute: null,
        };
        corrections.current = navigation;

        const controller = new AbortController();
        activeController.current = controller;
        const { signal } = controller;
        const isCurrent = () => !signal.aborted && activeController.current === controller
            && committed.current.key === key && committed.current.admin && !committed.current.navigationPending;
        if (!isCurrent()) return;
        setState({ key, data: null, error: null });
        const showError = (error: IMessageFailure | null) =>
        {
            if (isCurrent()) setState({ key, data: null, error });
        };

        void Promise.resolve().then(async () =>
        {
            if (!isCurrent()) return;

            const route = new URLSearchParams(serialized);
            const taskId = route.get("taskId")?.toLowerCase();
            const requestedPage = query.pageNumber;
            let data = await searchAdminTasks(query, signal, generation);
            if (!isCurrent()) return;

            const containsTask = (result: typeof data) => result.items.some((task) => task.id.toLowerCase() === taskId);
            if (!taskId || containsTask(data))
            {
                setState({ key, data, error: null });
                return;
            }

            // The page in the URL is a hint. Start at the beginning and skip the page already checked.
            for (let page = 1; page <= data.pagination.totalPages && page <= maxSearchPage; page++)
            {
                if (!isCurrent()) return;
                if (page === requestedPage) continue;
                data = await searchAdminTasks({ ...query, pageNumber: page }, signal, generation);
                if (!isCurrent()) return;
                if (!containsTask(data)) continue;

                if (navigation.count >= maxPageCorrections)
                {
                    showError({ key: "incoming.theRoutingQueueChangedWhileLocating" });
                    return;
                }
                route.set("page", String(page));
                if (!isCurrent()) return;
                navigation.count++;
                navigation.expectedRoute = `${operation}:${route.toString()}`;
                // The replacement runs its own UUID verification before the matching page is shown.
                setParams(route, { replace: true });
                return;
            }
            if (data.pagination.totalPages > maxSearchPage)
            {
                showError({ key: "incoming.taskSearchExceededTheSupportedPage" });
                return;
            }
            showError({ key: "incoming.thisEscalatedTaskIsUnavailableOr" });
        }).catch((failure: unknown) =>
        {
            if (isCurrent()) showError({ key: "incoming.actionFailed", cause: failure });
        });
        return () => controller.abort();
    }, [admin, navigationPending, key, navigationType, operation, routeKey, serialized, generation, query, setParams]);
    const current = state?.key === key ? state : null;
    function update(name: string, value: string)
    {
        setParams((previous) =>
{
 const next = new URLSearchParams(previous); if (value) next.set(name, value); else next.delete(name); next.delete("page"); return next;
});
    }
    function closeAndRefresh()
    {
        setSelected(null); setRefresh((value) => value + 1);
    }
    function changePage(page: number)
    {
        const next = new URLSearchParams(params);
        next.delete("taskId");
        next.set("page", String(page));
        setParams(next);
    }
    function resetFilters()
    {
        setReviewer(null);
        const next = new URLSearchParams();
        const taskId = params.get("taskId");
        if (taskId) next.set("taskId", taskId);
        setParams(next);
    }
    const highlightedTaskId = params.get("taskId")?.toLowerCase() ?? null;
    const reviewerId = params.get("reviewer");
    const selectedReviewer = reviewerId && (reviewer?.id === reviewerId ? reviewer : { id: reviewerId, displayName: t("incoming.selectedReviewer") });
    const action = (task: AdminApprovalTaskSummary) => <ActionButton type="button" onClick={() => setSelected(task)}>{t("incoming.reassignReviewer")}</ActionButton>;
    function dueLabel(task: AdminApprovalTaskSummary): string
    {
        return task.status === "WAITING" || !task.dueAt ? "—" : `${formatInstantBangkok(task.dueAt, locale)} (${t("timezone.bangkok")})`;
    }
    function isOverdue(task: AdminApprovalTaskSummary): boolean
    {
        return task.status === "ACTIONABLE" && task.overdue;
    }
    return <div className="space-y-6"><PageHeader title={t("incoming.escalationsAndReviewerRouting")} /><p className="max-w-3xl text-sm text-muted-foreground">{t("incoming.routingMetadataOnlyDefaultViewShows")}</p>
        {!admin ? <p role="alert">{t("incoming.administratorAccessRequired")}</p> : <>
            <UrlParameterNotice visible={recovered} dismiss={dismiss} />
            <form className="flex flex-wrap items-end gap-3" onSubmit={(event) =>
{
 event.preventDefault(); update("search", term.trim());
}}><CollectionSearchField label={t("incoming.requestNumber")} maxLength={100} value={term} onChange={(event) => setTerm(event.target.value)} /><ActionButton type="submit">{t("incoming.search")}</ActionButton><ActionButton type="button" onClick={() => setRefresh((value) => value + 1)}>{t("incoming.refresh")}</ActionButton><ActionButton type="button" onClick={resetFilters}>{t("incoming.resetFilters")}</ActionButton></form>
            <div className="grid gap-4 rounded-lg border p-4 sm:grid-cols-2 lg:grid-cols-3"><label className="grid gap-1 text-sm">{t("incoming.taskStatus")}<select className="min-h-11 rounded-md border bg-background px-3" value={params.get("status") ?? ""} onChange={(event) => update("status", event.target.value)}><option value="">{t("incoming.defaultOverdueView")}</option><option value="ACTIONABLE">{t("incoming.actionable")}</option><option value="WAITING">{t("incoming.waiting")}</option></select></label><label className="grid gap-1 text-sm">{t("incoming.stage")}<select className="min-h-11 rounded-md border bg-background px-3" value={params.get("stage") ?? ""} onChange={(event) => update("stage", event.target.value)}><option value="">{t("incoming.allStages")}</option><option value="1">{t("incoming.stage1")}</option><option value="2">{t("incoming.stage2")}</option></select></label><label className="grid gap-1 text-sm">{t("incoming.overdue")}<select className="min-h-11 rounded-md border bg-background px-3" value={params.get("overdue") ?? ""} onChange={(event) => update("overdue", event.target.value)}><option value="">{t("incoming.any")}</option><option value="true">{t("incoming.overdue")}</option><option value="false">{t("incoming.notOverdue")}</option></select></label>{["dueFrom", "dueTo"].map((name) => <label key={name} className="grid gap-1 text-sm">{name === "dueFrom" ? t("incoming.dueFromBangkok") : t("incoming.dueThroughBangkok")}<input type="datetime-local" className="min-h-11 min-w-0 rounded-md border bg-background px-3" value={params.get(name) ?? ""} onChange={(event) => update(name, event.target.value)} /></label>)}<label className="grid gap-1 text-sm">{t("incoming.sort")}<select className="min-h-11 rounded-md border bg-background px-3" value={params.get("sort") ?? "dueAt asc"} onChange={(event) => update("sort", event.target.value)}>{Object.entries(sortLabels).map(([value, label]) => <option key={value} value={value}>{t(label)}</option>)}</select></label><ReviewerPicker admin value={selectedReviewer || null} onChange={(value) =>
{
 setReviewer(value); update("reviewer", value?.id ?? "");
}} /></div>
            <RequestCollection items={current?.data?.items ?? []} pagination={current?.data?.pagination ?? null} loading={!current || !current.data && !current.error} error={formatMessageFailure(current?.error, locale)} columns={[t("incoming.request"), t("incoming.stageStatus"), t("incoming.assignedReviewer"), t("incoming.deadline"), t("incoming.actions")]} onRetry={() => setRefresh((value) => value + 1)} onPageChange={changePage} emptyMessage={t("incoming.noApprovalSlotsMatchThisRouting")} renderDesktopRow={(task) => <><td className="p-3 font-medium">{task.requestNumber}{highlightedTaskId === task.id.toLowerCase() && <span className="ml-2 inline-flex items-center rounded-full bg-primary/10 px-2 py-0.5 text-xs font-medium text-foreground">{t("incoming.escalatedTask")}</span>}</td><td className="p-3">{t("bulk.stage", { number: task.stageNumber })} · {t(task.status === "WAITING" ? "incoming.waiting" : "incoming.actionable")} · {t("incoming.taskVersionNumber", { version: task.version })}</td><td className="p-3">{task.assignedReviewer.displayName}</td><td className="p-3"><span>{dueLabel(task)}</span>{isOverdue(task) && <p className="mt-1 inline-flex items-center gap-1 font-medium text-destructive"><AlertTriangle aria-hidden="true" className="size-3.5" />{t("incoming.overdue")}</p>}</td><td className="p-3">{action(task)}</td></>} renderMobileCard={(task) => <div className="space-y-2"><p className="font-medium">{task.requestNumber} · {t("bulk.stage", { number: task.stageNumber })}{highlightedTaskId === task.id.toLowerCase() && <span className="ml-2 inline-flex items-center rounded-full bg-primary/10 px-2 py-0.5 text-xs font-medium text-foreground">{t("incoming.escalatedTask")}</span>}</p><p>{t("incoming.taskVersionNumber", { version: task.version })} · {t(task.status === "WAITING" ? "incoming.waiting" : "incoming.actionable")} · {task.assignedReviewer.displayName}</p><div className="flex flex-wrap items-center gap-2"><span>{dueLabel(task)}</span>{isOverdue(task) && <span className="inline-flex items-center gap-1 font-medium text-destructive"><AlertTriangle aria-hidden="true" className="size-3.5" />{t("incoming.overdue")}</span>}</div>{action(task)}</div>} />
        </>}{admin && selected && <ReassignDialog task={selected} onClose={() => setSelected(null)} onSaved={closeAndRefresh} />}
    </div>;
}
