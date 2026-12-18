import { useScopedState } from "~/lib/useScopedState";
import type { DecisionRequest } from "@workflow/contracts";
import { useI18n } from "~/lib/i18n";
import { approverSlotLabel } from "~/modules/requests/requestPresentation";
import { DecisionActions, type DecisionReasons } from "./DecisionActions";
import { AuditTimeline } from "~/modules/requests/AuditTimeline";
import { useEffect, useState } from "react";
import { useParams } from "react-router";
import { useSession } from "~/modules/auth/sessionContext";
import { RevisionViewer } from "~/modules/requests/RevisionViewer";
import { RequestResult } from "~/modules/requests/RequestResult";
import { readApprovalTaskResult } from "~/services/approvalTaskService";
import { formatInstant } from "~/modules/reviews/formatDue";
import { isApiFailure } from "~/api/errors";
import { Button } from "~/components/ui/button";
import { StatusBadge } from "~/components/status/StatusBadge";
import { ApprovalProgress } from "~/modules/requests/ApprovalProgress";

const decisionLabels = {
    APPROVE: "reviews.Approve",
    REJECT: "reviews.Reject",
    RETURN: "reviews.Return",
} as const;

type TaskResult = Awaited<ReturnType<typeof readApprovalTaskResult>>;
type TaskErrorKey = "reviews.CouldNotLoadThisTaskPleaseTryAgain" | "reviews.ThisTaskIsUnavailable";
interface IState
{
    key: string;
    result: TaskResult | null;
    errorKey?: TaskErrorKey;
    requestId?: string;
    retryable?: boolean;
}

export function ReviewTaskPage()
{
    const { t, locale } = useI18n();
    const { taskId } = useParams();
    const { status, user, generation } = useSession();
    const [reasonState, setReasonState] = useState<{ scope: string; reasons: DecisionReasons } | null>(null);
    const [acceptedScope, setAcceptedScope] = useState("");
    const scope = `${generation}:${user?.id}:${taskId}`;
    const [attempt, setAttempt] = useState(0);
    const eligible = status === "authenticated" && !!user;
    const key = `${generation}:${user?.id ?? ""}:${taskId ?? ""}:${attempt}`;
    const [state, setState] = useScopedState<IState | null>(key, null);
    useEffect(() =>
    {
        if (!eligible || !taskId) return;
        const controller = new AbortController();
        void readApprovalTaskResult(taskId, controller.signal, generation).then((result) =>
        {
            if (!controller.signal.aborted) setState({ key, result });
        }).catch((failure: unknown) =>
        {
            if (!controller.signal.aborted)
            {
                const serverError = isApiFailure(failure) && failure.kind === "http" && [500, 503].includes(failure.status ?? 0);
                const retryable = isApiFailure(failure) && (failure.kind === "network" || serverError);
                setState({ key, result: null, errorKey: retryable ? "reviews.CouldNotLoadThisTaskPleaseTryAgain" : "reviews.ThisTaskIsUnavailable", requestId: serverError ? failure.requestId : undefined, retryable });
            }
        });
        return () => controller.abort();
    }, [eligible, taskId, generation, key, setState]);
    const current = eligible && state?.key === key ? state : null;
    const result = current?.result;
    const slots = result?.detail?.currentApprovers.filter((slot) => slot.stageNumber === result.detail?.currentStageNumber) ?? [];
    const validStage = result && result.detail?.currentStageNumber === result.task.stageNumber && slots.some((slot) => slot.slotId === result.task.slotId && slot.status === "ACTIONABLE");
    const reasons = reasonState?.scope === scope ? reasonState.reasons : {};
    const savedDecisions = (Object.keys(decisionLabels) as Array<keyof typeof decisionLabels>).filter((decision) => reasons[decision]);

    function saveReason(value: string, decision: DecisionRequest["decision"])
    {
        setReasonState((previous) => ({
            scope,
            reasons: { ...(previous?.scope === scope ? previous.reasons : {}), [decision]: value },
        }));
    }
    return <div className="mx-auto max-w-3xl space-y-6">
        <h1 className="text-2xl font-semibold">{t("reviews.ReviewTask")}</h1>
        {!eligible && status !== "loading" && status !== "idle" ? <p role="alert">{t("reviews.ThisTaskIsUnavailable")}</p> : result && !result.task.canCurrentUserDecide ? <><section aria-label={t("reviews.HandledTask")} className="space-y-3 rounded-lg border bg-card p-6"><h2 className="text-xl font-semibold">{t("reviews.ReadOnlyHandledTask")}</h2><p>{t("reviews.Stage")} {result.task.stageNumber} · {approverSlotLabel(result.task.status, locale)}</p><p>{t("reviews.OnlyYourHandledDecisionIsAvailableHereCurrentRequestContentsAreNotIncluded")}</p></section>{result.revision && <RevisionViewer revision={result.revision} cycleId={result.task.cycleId} />}<AuditTimeline requestId={result.task.requestId} /></> : result && !validStage ? <div role="alert" className="space-y-3"><p>{t("reviews.ThisTaskIsUnavailable")}</p><Button onClick={() => setAttempt((value) => value + 1)}>{t("reviews.ReloadTask")}</Button></div> : current?.errorKey ? <div role="alert" className="space-y-3"><p>{t(current.errorKey)}</p>{current.requestId && <p className="select-text">{t("reviews.RequestId")}: {current.requestId}</p>}{current.retryable && <Button onClick={() => setAttempt((value) => value + 1)}>{t("reviews.Retry")}</Button>}</div> : result?.detail ? <>
            {acceptedScope !== scope && <section aria-label={t("reviews.TaskSummary")} className="space-y-4 rounded-lg border bg-card p-6">
                <h2 className="text-xl font-semibold">{t("reviews.TaskSummary")}</h2>
                <dl className="grid gap-4 sm:grid-cols-2">
                    <div><dt className="text-sm text-muted-foreground">{t("reviews.Status")}</dt><dd><StatusBadge status={result.task.status} /></dd></div>
                    <div><dt className="text-sm text-muted-foreground">{t("reviews.Stage")}</dt><dd>{result.task.stageNumber}</dd></div>
                    <div><dt className="text-sm text-muted-foreground">{t("reviews.AssignedReviewer")}</dt><dd>{result.task.assignedReviewer.displayName}</dd></div>
                    <div><dt className="text-sm text-muted-foreground">{t("reviews.Due")}</dt><dd>{result.task.dueAt ? <time dateTime={result.task.dueAt}>{formatInstant(result.task.dueAt, locale)}</time> : t("reviews.NoDueDate")}</dd></div>
                    <div><dt className="text-sm text-muted-foreground">{t("reviews.TaskVersion")}</dt><dd>{result.task.version}</dd></div>
                </dl>
                <ApprovalProgress approvers={result.detail.currentApprovers} currentStageNumber={result.detail.currentStageNumber} />
            </section>}
            <DecisionActions key={`${generation}:${taskId}:${result.task.version}`} task={result.task} requestLabel={result.detail.requestNumber ?? result.detail.title} reasons={reasons} onReason={saveReason} onAccepted={() => setAcceptedScope(scope)} onUnavailable={() => setState({ key, result: null, errorKey: "reviews.ThisTaskIsUnavailable" })} onReload={() => setAttempt((value) => value + 1)} />
            {acceptedScope !== scope && <><RequestResult detail={result.detail} definition={result.definition} /><AuditTimeline requestId={result.task.requestId} /></>}
        </> : <p role="status">{t("reviews.LoadingTask")}</p>}
        {savedDecisions.length > 0 && (current?.errorKey || result && !result.task.canCurrentUserDecide) && (
            <section aria-label={t("reviews.SavedDecisionReason")} className="space-y-3">
                {savedDecisions.map((decision) => (
                    <div key={decision} className="space-y-2">
                        <p>{t("reviews.SavedReason")} ({t(decisionLabels[decision])}): {reasons[decision]}</p>
                        <Button aria-label={`${t("reviews.DiscardSavedReason")} (${t(decisionLabels[decision])})`} onClick={() => saveReason("", decision)}>
                            {t("reviews.DiscardSavedReason")}
                        </Button>
                    </div>
                ))}
            </section>
        )}
    </div>;
}
