import { FeedbackNotice } from "~/components/feedback/FeedbackNotice";
import { presentLocalizedFailure, type IMessageFailure } from "~/lib/i18n/errors";
import { requestStatusLabel } from "~/modules/requests/requestPresentation";
import { useI18n } from "~/lib/i18n";
import { useEffect, useRef, useState } from "react";
import type { ApprovalTask, DecisionRequest } from "@workflow/contracts";
import { useSession } from "~/modules/auth/sessionContext";
import { DecisionAttempt } from "~/services/decisionService";
import { refreshAfterDecision } from "~/services/approvalTaskService";
import { isApiFailure } from "~/api/errors";
import { Button } from "~/components/ui/button";
import { AuditTimeline } from "~/modules/requests/AuditTimeline";
import { DecisionDialog } from "./DecisionDialog";
export type DecisionReasons = Partial<Record<DecisionRequest["decision"], string>>;

interface IDecisionActionsProps
{
    task: ApprovalTask;
    requestLabel: string;
    onReload: () => void;
    reasons: DecisionReasons;
    onReason: (value: string, decision: DecisionRequest["decision"]) => void;
    onAccepted: () => void;
    onUnavailable: () => void;
}
export function DecisionActions({ task, requestLabel, onReload, reasons, onReason, onAccepted, onUnavailable }: IDecisionActionsProps)
{
    const { t, locale } = useI18n();
    const { generation } = useSession();
    const [decision, setDecision] = useState<DecisionRequest["decision"] | null>(null);
    const [pending, setPending] = useState(false);
    const [stale, setStale] = useState(false);
    const [error, setError] = useState<(IMessageFailure & { decision: DecisionRequest["decision"] }) | null>(null);
    const reason = decision ? reasons[decision] ?? "" : "";
    const [success, setSuccess] = useState<Awaited<ReturnType<typeof refreshAfterDecision>> | null>(null);
    const attempt = useRef(new DecisionAttempt());
    const busy = useRef(false);
    const alive = useRef(true);
    useEffect(() =>
    {
        alive.current = true;
        return () =>
{
 alive.current = false;
};
    }, []);
    function openDecision(next: DecisionRequest["decision"])
    {
        if (error?.decision !== next) setError(null);
        setDecision(next);
    }

    async function confirm()
    {
        if (!decision || busy.current || stale) return;
        busy.current = true;
        setPending(true);
        setError(null);
        try
        {
            const accepted = await attempt.current.Submit(task.id, { decision, ...(reason.trim() ? { reason: reason.trim() } : {}), expectedVersion: task.version }, generation);
            // Once accepted, never offer a fresh mutation because a subsequent read failed.
            if (!alive.current) return;
            setDecision(null);
            onAccepted();
            const result = await refreshAfterDecision(task, accepted, generation);
            if (alive.current) setSuccess(result);
        }
        catch (failure)
        {
            if (!alive.current) return;
            if (isApiFailure(failure) && [403, 404].includes(failure.status ?? 0))
            {
                setDecision(null);
                setStale(true);
                onUnavailable();
            }
            else if (isApiFailure(failure) && failure.status === 409)
            {
                setStale(true);
            }
            else
            {
                setError({ decision, key: "reviews.CouldNotConfirmTheDecisionRetryTheUnchangedActionSafely", cause: failure });
            }
        }
        finally
        {
            busy.current = false;
            if (alive.current) setPending(false);
        }
    }
    const errorView = error ? presentLocalizedFailure(error.cause, t(error.key), locale) : null;
    const errorMessage = errorView ? `${errorView.message}${errorView.requestId ? ` ${t("reviews.SupportId")}: ${errorView.requestId}` : ""}` : "";
    const currentStage = success?.detail ? success.detail.currentStageNumber : success?.decision.currentStageNumber;
    if (success) return <section className="space-y-4"><FeedbackNotice tone="success">{t("reviews.DecisionRecorded")} {requestStatusLabel(success.detail?.status ?? success.decision.requestStatus, locale)}. {t("reviews.CurrentStage")} {currentStage === null ? t("reviews.NoActiveStage") : `${t("reviews.Stage")} ${currentStage}`}. {success.refreshFailed && t("reviews.RefreshFailed")}</FeedbackNotice><AuditTimeline requestId={task.requestId} /></section>;
    return <section aria-label={t("reviews.DecisionActions")} className="space-y-3">
        {stale ? <div role="alert"><p>{t("reviews.ThisTaskChangedYourReasonHasBeenRetainedReloadBeforeDecidingAgain")}</p>{reason && <p>{t("reviews.SavedReason")}: {reason}</p>}<Button onClick={onReload}>{t("reviews.ReloadTask")}</Button></div> : <div className="flex flex-wrap gap-3"><Button disabled={pending} onClick={() => openDecision("APPROVE")}>{t("reviews.Approve")}</Button><Button disabled={pending} onClick={() => openDecision("RETURN")}>{t("reviews.Return")}</Button><Button className="bg-destructive px-4 py-2 text-destructive-foreground" disabled={pending} onClick={() => openDecision("REJECT")}>{t("reviews.Reject")}</Button></div>}
        {decision && !stale && <DecisionDialog decision={decision} requestLabel={requestLabel} stageNumber={task.stageNumber} reason={reason} pending={pending} error={errorMessage} onReason={(value) => onReason(value, decision)} onCancel={() => setDecision(null)} onConfirm={() => void confirm()} />}
    </section>;
}
