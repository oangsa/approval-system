import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { useLocation, useNavigationType, useSearchParams } from "react-router";
import { AlertTriangle } from "lucide-react";
import type { AdminApprovalTaskSummary, DelegationCandidate } from "@workflow/contracts";
import { ActionButton } from "~/components/actions/ActionButton";
import { RequestCollection } from "~/components/collections/RequestCollection";
import { PageHeader } from "~/components/layout/PageHeader";
import { useSession } from "~/modules/auth/sessionContext";
import { ReviewerPicker } from "~/modules/delegations/ReviewerPicker";
import { formatInstant } from "~/modules/reviews/formatDue";
import { reviewerFailure, searchAdminTasks } from "~/services/reviewerManagementService";
import { buildAdminTaskQuery } from "./adminTaskQuery";
import { ReassignDialog } from "./ReassignDialog";

const maxSearchPage = 10000;
const maxPageCorrections = 2;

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
    const { user, generation } = useSession();
    const admin = !!user?.roles.includes("ADMINISTRATOR");
    const [params, setParams] = useSearchParams();
    const { key: locationKey } = useLocation();
    const navigationType = useNavigationType();
    const serialized = params.toString();
    const [refresh, setRefresh] = useState(0);
    const operation = `${generation}:${refresh}`;
    const routeKey = `${operation}:${serialized}`;
    const key = `${locationKey}:${routeKey}`;
    const [state, setState] = useState<{ key: string; data: Awaited<ReturnType<typeof searchAdminTasks>> | null; error: string } | null>(null);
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
    const [selected, setSelected] = useState<AdminApprovalTaskSummary | null>(null);
    const [reviewer, setReviewer] = useState<DelegationCandidate | null>(null);
    const [term, setTerm] = useState(params.get("search") ?? "");
    useEffect(() =>
    {
        setTerm(params.get("search") ?? "");
        setSelected(null);
    }, [locationKey, params]);
    useEffect(() =>
    {
        if (!admin)
        {
            corrections.current = null;
            return;
        }

        if (navigationPending) return;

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
        setState({ key, data: null, error: "" });
        const showError = (error: string) =>
        {
            if (isCurrent()) setState({ key, data: null, error });
        };

        void Promise.resolve().then(async () =>
        {
            if (!isCurrent()) return;

            const route = new URLSearchParams(serialized);
            let query: ReturnType<typeof buildAdminTaskQuery>;
            try
            {
                query = buildAdminTaskQuery(route);
            }
            catch
            {
                showError("Invalid routing filters or task link.");
                return;
            }
            const taskId = route.get("taskId")?.toLowerCase();
            const requestedPage = query.pageNumber;
            let data = await searchAdminTasks(query, signal, generation);
            if (!isCurrent()) return;

            const containsTask = (result: typeof data) => result.items.some((task) => task.id.toLowerCase() === taskId);
            if (!taskId || containsTask(data))
            {
                setState({ key, data, error: "" });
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
                    showError("The routing queue changed while locating this task. Please retry.");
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
                showError("Task search exceeded the supported page limit.");
                return;
            }
            showError("This escalated task is unavailable or has been resolved.");
        }).catch((failure: unknown) =>
        {
            if (isCurrent()) showError(reviewerFailure(failure));
        });
        return () => controller.abort();
    }, [admin, navigationPending, key, navigationType, operation, routeKey, serialized, generation, setParams]);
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
    const selectedReviewer = reviewerId && (reviewer?.id === reviewerId ? reviewer : { id: reviewerId, displayName: "Selected reviewer" });
    const action = (task: AdminApprovalTaskSummary) => <ActionButton type="button" onClick={() => setSelected(task)}>Reassign reviewer</ActionButton>;
    function dueLabel(task: AdminApprovalTaskSummary): string
    {
        return task.status === "WAITING" || !task.dueAt ? "—" : formatInstant(task.dueAt);
    }
    function isOverdue(task: AdminApprovalTaskSummary): boolean
    {
        return task.status === "ACTIONABLE" && task.overdue;
    }
    return <div className="space-y-6"><PageHeader title="Escalations and reviewer routing" /><p className="max-w-3xl text-sm text-muted-foreground">Routing metadata only. Default view shows overdue actionable slots. Filter Waiting to correct future-stage assignments before activation.</p>
        {!admin ? <p role="alert">Administrator access required.</p> : <><form className="flex flex-wrap items-end gap-3" onSubmit={(event) =>
{
 event.preventDefault(); update("search", term.trim());
}}><label className="grid gap-1 text-sm">Request number<input className="min-h-11 rounded-md border bg-background px-3" maxLength={100} value={term} onChange={(event) => setTerm(event.target.value)} /></label><ActionButton type="submit">Search</ActionButton><ActionButton type="button" onClick={() => setRefresh((value) => value + 1)}>Refresh</ActionButton><ActionButton type="button" onClick={resetFilters}>Reset filters</ActionButton></form>
            <div className="grid gap-4 rounded-lg border p-4 sm:grid-cols-2 lg:grid-cols-3"><label className="grid gap-1 text-sm">Task status<select className="min-h-11 rounded-md border bg-background px-3" value={params.get("status") ?? ""} onChange={(event) => update("status", event.target.value)}><option value="">Default overdue view</option><option value="ACTIONABLE">Actionable</option><option value="WAITING">Waiting</option></select></label><label className="grid gap-1 text-sm">Stage<select className="min-h-11 rounded-md border bg-background px-3" value={params.get("stage") ?? ""} onChange={(event) => update("stage", event.target.value)}><option value="">All stages</option><option value="1">Stage 1</option><option value="2">Stage 2</option></select></label><label className="grid gap-1 text-sm">Overdue<select className="min-h-11 rounded-md border bg-background px-3" value={params.get("overdue") ?? ""} onChange={(event) => update("overdue", event.target.value)}><option value="">Any</option><option value="true">Overdue</option><option value="false">Not overdue</option></select></label>{["dueFrom", "dueTo"].map((name) => <label key={name} className="grid gap-1 text-sm">{name === "dueFrom" ? "Due from (Bangkok)" : "Due through (Bangkok)"}<input type="datetime-local" className="min-h-11 min-w-0 rounded-md border bg-background px-3" value={params.get(name) ?? ""} onChange={(event) => update(name, event.target.value)} /></label>)}<label className="grid gap-1 text-sm">Sort<select className="min-h-11 rounded-md border bg-background px-3" value={params.get("sort") ?? "dueAt asc"} onChange={(event) => update("sort", event.target.value)}>{["dueAt asc", "dueAt desc", "updatedAt asc", "updatedAt desc", "createdAt asc", "createdAt desc", "requestNumber asc", "requestNumber desc"].map((value) => <option key={value}>{value}</option>)}</select></label><ReviewerPicker admin value={selectedReviewer || null} onChange={(value) =>
{
 setReviewer(value); update("reviewer", value?.id ?? "");
}} /></div>
            <RequestCollection items={current?.data?.items ?? []} pagination={current?.data?.pagination ?? null} loading={!current || !current.data && !current.error} error={current?.error ?? ""} columns={["Request", "Stage / status", "Assigned reviewer", "Deadline", "Actions"]} onRetry={() => setRefresh((value) => value + 1)} onPageChange={changePage} emptyMessage="No approval slots match this routing search." renderDesktopRow={(task) => <><td className="p-3 font-medium">{task.requestNumber}{highlightedTaskId === task.id.toLowerCase() && <span className="ml-2 inline-flex items-center rounded-full bg-primary/10 px-2 py-0.5 text-xs font-medium text-foreground">Escalated task</span>}</td><td className="p-3">Stage {task.stageNumber} · {task.status} · Task version {task.version}</td><td className="p-3">{task.assignedReviewer.displayName}</td><td className="p-3"><span>{dueLabel(task)}</span>{isOverdue(task) && <p className="mt-1 inline-flex items-center gap-1 font-medium text-destructive"><AlertTriangle aria-hidden="true" className="size-3.5" />Overdue</p>}</td><td className="p-3">{action(task)}</td></>} renderMobileCard={(task) => <div className="space-y-2"><p className="font-medium">{task.requestNumber} · Stage {task.stageNumber}{highlightedTaskId === task.id.toLowerCase() && <span className="ml-2 inline-flex items-center rounded-full bg-primary/10 px-2 py-0.5 text-xs font-medium text-foreground">Escalated task</span>}</p><p>Task version {task.version} · {task.status} · {task.assignedReviewer.displayName}</p><div className="flex flex-wrap items-center gap-2"><span>{dueLabel(task)}</span>{isOverdue(task) && <span className="inline-flex items-center gap-1 font-medium text-destructive"><AlertTriangle aria-hidden="true" className="size-3.5" />Overdue</span>}</div>{action(task)}</div>} />
        </>}{admin && selected && <ReassignDialog task={selected} onClose={closeAndRefresh} onSaved={closeAndRefresh} />}
    </div>;
}
