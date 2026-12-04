import { useI18n, type TranslationKey } from "~/lib/i18n";
import { presentLocalizedFailure } from "~/lib/i18n/errors";
import { formatInstantBangkok } from "~/lib/i18n/formatters";

import { useEffect, useState } from "react";
import { readTimeline } from "~/services/decisionService";
import { useSession } from "~/modules/auth/sessionContext";
import { Button } from "~/components/ui/button";

interface IAuditTimelineProps { requestId: string; }
interface ITimelineProps extends IAuditTimelineProps { generation: number; signedIn: boolean; }

const eventLabels: Record<string, TranslationKey> = {
    REQUEST_CREATED: "requests.eventCreated",
    DRAFT_UPDATED: "requests.eventDraftUpdated",
    REQUEST_SUBMITTED: "requests.eventSubmitted",
    REQUEST_RESUBMITTED: "requests.eventResubmitted",
    DECISION_APPROVE: "requests.eventDecisionApprove",
    DECISION_REJECT: "requests.eventDecisionReject",
    DECISION_RETURN: "requests.eventDecisionReturn",
    REQUEST_APPROVED: "requests.eventApproved",
    REQUEST_REJECTED: "requests.eventRejected",
    REQUEST_RETURNED: "requests.eventReturned",
    REQUEST_WITHDRAWN: "requests.eventWithdrawn",
};

export function AuditTimeline({ requestId }: IAuditTimelineProps)
{
    const { generation, user } = useSession();
    const identity = JSON.stringify([requestId, generation, user?.id, [...(user?.roles ?? [])].sort()]);
    return <Timeline key={identity} requestId={requestId} generation={generation} signedIn={Boolean(user)} />;
}

function Timeline({ requestId, generation, signedIn }: ITimelineProps)
{
    const { locale, t } = useI18n();
    const [page, setPage] = useState(1);
    const [attempt, setAttempt] = useState(0);
    const scope = `${page}:${attempt}`;
    const [state, setState] = useState<{ scope: string; result?: Awaited<ReturnType<typeof readTimeline>>; failure?: unknown } | null>(null);
    useEffect(() =>
    {
        const controller = new AbortController();
        if (signedIn) void readTimeline(requestId, page, controller.signal, generation).then((result) =>
        {
            if (!controller.signal.aborted) setState({ scope, result });
        }).catch((failure: unknown) =>
        {
            if (!controller.signal.aborted) setState({ scope, failure });
        });
        return () => controller.abort();
    }, [scope, requestId, page, generation, signedIn]);
    const current = state?.scope === scope ? state : null;
    const error = current?.failure ? presentLocalizedFailure(current.failure, t("requests.historyError"), locale) : null;
    return <section aria-label={t("requests.historyTitle")} className="space-y-4">
        <h2 className="text-lg font-semibold">{t("requests.historyTitle")}</h2>
        <p className="text-sm text-muted-foreground">{t("requests.historyDescription")}</p>
        {error ? <div role="alert" className="space-y-3"><p>{error.message}</p>{error.requestId && <p>{t("requests.requestId", { id: error.requestId })}</p>}{!error.terminal && <Button className="border px-4 py-2" onClick={() => setAttempt((value) => value + 1)}>{t("requests.retryHistory")}</Button>}</div> : !current?.result ? <p role="status">{t("requests.loadingHistory")}</p> : <>
            {current.result.items.length === 0 ? <p>{t("requests.noHistory")}</p> : <ol className="ms-2 space-y-4 border-s ps-5">{current.result.items.map((item) => <li key={item.id} className="relative space-y-1 rounded-lg border bg-card p-4 wrap-anywhere"><span aria-hidden="true" className="absolute -start-[1.625rem] top-5 size-2.5 rounded-full border-2 border-background bg-primary" /><p className="font-medium">{Object.hasOwn(eventLabels, item.eventType) ? t(eventLabels[item.eventType]!) : t("requests.historyEvent")}</p><p>{item.actor?.displayName ?? t("requests.system")} · <time dateTime={item.occurredAt}>{formatInstantBangkok(item.occurredAt, locale)}</time></p>{item.note && <p>{item.note}</p>}{item.cycleId && <p className="text-xs text-muted-foreground">{t("requests.cycleId", { id: item.cycleId })}</p>}{item.revisionId && <p className="text-xs text-muted-foreground">{t("requests.revisionId", { id: item.revisionId })}</p>}</li>)}</ol>}
            <nav aria-label={t("requests.historyPages")} className="flex items-center gap-3"><Button className="border px-4 py-2" disabled={!current.result.pagination.hasPrevious} onClick={() => setPage((value) => value - 1)}>{t("requests.previousHistory")}</Button><span className="tabular-nums">{t("requests.page", { number: current.result.pagination.currentPage })}</span><Button className="border px-4 py-2" disabled={!current.result.pagination.hasNext} onClick={() => setPage((value) => value + 1)}>{t("requests.nextHistory")}</Button></nav>
        </>}
    </section>;
}
