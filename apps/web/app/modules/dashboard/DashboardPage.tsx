import { FeedbackNotice } from "~/components/feedback/FeedbackNotice";
import { useI18n } from "~/lib/i18n";
import { useEffect, useState } from "react";
import { Link } from "react-router";
import { requestStatusSchema, type DashboardDTO } from "@workflow/contracts";
import { ActionButton } from "~/components/actions/ActionButton";
import { PageHeader } from "~/components/layout/PageHeader";
import { useSession } from "~/modules/auth/sessionContext";
import { requestStatusLabel } from "~/modules/requests/requestPresentation";
import { presentLocalizedFailure } from "~/lib/i18n/errors";
import { formatInstantBangkok } from "~/lib/i18n/formatters";
import { StatusBadge } from "~/components/status/StatusBadge";
import { readDashboard } from "~/services/dashboardService";

const labels: Record<string, import("~/lib/i18n").TranslationKey> = { ownRequests: "dashboard.MyRequests", pendingRequests: "dashboard.PendingRequests", returnedRequests: "dashboard.ReturnedRequests", approvedRequests: "dashboard.ApprovedRequests", rejectedRequests: "dashboard.RejectedRequests", pendingReviews: "dashboard.PendingReviews", overdueTasks: "dashboard.OverdueTasks", enabledPublishedTypes: "dashboard.EnabledPublishedTypes", activePolicyVersions: "dashboard.ActivePolicyVersions", activeAssignmentRules: "dashboard.ActiveAssignmentRules", actionableTasks: "dashboard.ActionableTasks" };
interface ICountsProps { values: Record<string, number>; }
function Counts({ values }: ICountsProps)
{
    const { t } = useI18n();
    return <dl className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">{Object.entries(values).map(([key, count]) => <div key={key} className="rounded-lg border bg-card p-4"><dt className="text-sm text-muted-foreground">{labels[key] ? t(labels[key]) : key}</dt><dd className="mt-1 text-2xl font-semibold tabular-nums">{count}</dd></div>)}</dl>;
}
export function DashboardPage()
{
    const { t, locale } = useI18n();
    const { generation, user } = useSession();
    const scope = `${generation}:${user?.id ?? ""}:${[...(user?.roles ?? [])].sort().join(",")}:${user?.department?.id ?? ""}`;
    const [attempt, setAttempt] = useState(0);
    const [state, setState] = useState<{ scope: string; data?: DashboardDTO; error?: unknown } | null>(null);
    useEffect(() =>
    {
        if (!user) return;
        const controller = new AbortController();
        readDashboard(controller.signal, generation).then((data) =>
{
 if (!controller.signal.aborted) setState({ scope, data });
}).catch((error: unknown) =>
{
 if (!controller.signal.aborted) setState({ scope, error });
});
        return () => controller.abort();
    }, [generation, scope, attempt, user]);
    const current = state?.scope === scope ? state : null;
    const error = current?.error ? presentLocalizedFailure(current.error, t("dashboard.CouldNotLoadDashboard"), locale) : null;
    const data = current?.data;
    return <div className="mx-auto max-w-7xl space-y-6"><PageHeader title={t("dashboard.Dashboard")} description={t("dashboard.YourCurrentApprovalActivity")} actions={<ActionButton type="button" onClick={() =>
{
 setState(null); setAttempt((value) => value + 1);
}}>{t("reviews.Refresh")}</ActionButton>} />
        {!current && <p role="status">{t("dashboard.LoadingDashboard")}</p>}
        {error && <FeedbackNotice tone="error"><p>{error.message}</p>{error.requestId && <p className="text-sm">{t("reviews.SupportId")}: {error.requestId}</p>}{!error.terminal && <ActionButton type="button" onClick={() =>
{
 setState(null); setAttempt((value) => value + 1);
}}>{t("reviews.Retry")}</ActionButton>}</FeedbackNotice>}
        {data && <><p className="text-sm text-muted-foreground">{t("dashboard.Updated")} <time dateTime={data.generatedAt}>{formatInstantBangkok(data.generatedAt, locale)}</time> ({t("timezone.bangkok")})</p>
            {"summary" in data && <Counts values={data.summary} />}
            {"recentRequests" in data && <section className="space-y-3 rounded-lg border bg-card p-4"><h2 className="font-semibold">{t("dashboard.RecentRequests")}</h2>{data.recentRequests.length ? <ul className="divide-y">{data.recentRequests.map((item) => <li className="py-2" key={item.id}><Link className="wrap-anywhere underline underline-offset-4" to={`/requests/${item.id}`}>{item.title || t("dashboard.UntitledDraft")}</Link> <span className="text-sm text-muted-foreground">— {requestStatusLabel(item.status, locale)}</span></li>)}</ul> : <p>{t("dashboard.NoRecentRequests")}</p>}</section>}
            {"pendingTasks" in data && <section className="space-y-3 rounded-lg border bg-card p-4"><h2 className="font-semibold">{t("dashboard.PendingReviews")}</h2>{data.pendingTasks.length ? <ul className="divide-y">{data.pendingTasks.map((item) => <li className="py-2" key={item.id}><Link className="underline underline-offset-4" to={`/reviews/${item.slotId}`}>{t("dashboard.ReviewStage")} {item.stageNumber}</Link> <span className="text-sm text-muted-foreground">— <StatusBadge status={item.status} /></span></li>)}</ul> : <p>{t("dashboard.NoPendingReviews")}</p>}</section>}
            {"recentDecisions" in data && <section className="space-y-3 rounded-lg border bg-card p-4"><h2 className="font-semibold">{t("dashboard.RecentDecisions")}</h2>{data.recentDecisions.length ? <ul className="divide-y">{data.recentDecisions.map((item) => <li className="py-2" key={item.id}><Link className="underline underline-offset-4" to={`/reviews/${item.taskId}`}>{item.decision === "APPROVE" ? t("reviews.Approve") : item.decision === "REJECT" ? t("reviews.Reject") : t("reviews.Return")}</Link> <time className="text-sm text-muted-foreground" dateTime={item.decidedAt}>{formatInstantBangkok(item.decidedAt, locale)}</time></li>)}</ul> : <p>{t("dashboard.NoRecentDecisions")}</p>}</section>}
            {"administration" in data && <section className="space-y-4"><h2 className="text-lg font-semibold">{t("dashboard.Administration")}</h2><Counts values={{ ...data.administration.configuration, ...data.administration.escalation }} /><div className="rounded-lg border bg-card p-4"><h3 className="font-medium">{t("dashboard.RequestsByStatus")}</h3>{data.administration.statusCounts.length ? <ul>{data.administration.statusCounts.map((row) => <li className="flex justify-between gap-4 py-1" key={row.key}><span>{requestStatusSchema.safeParse(row.key).success ? requestStatusLabel(requestStatusSchema.parse(row.key), locale) : row.label}</span><span className="tabular-nums">{row.count}</span></li>)}</ul> : <p>{t("dashboard.NoRequests")}</p>}</div></section>}
        </>}
    </div>;
}
