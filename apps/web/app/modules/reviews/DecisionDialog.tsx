import { useI18n } from "~/lib/i18n";
import { useEffect, useRef } from "react";
import type { DecisionRequest } from "@workflow/contracts";
import { decisionRequestSchema, decisionReasonMaximumLength } from "@workflow/contracts";
import { trapDialogTab } from "~/components/collections/CollectionDialog";
import { Button } from "~/components/ui/button";
import { Input } from "~/components/ui/input";
interface IDecisionDialogProps
{
    decision: DecisionRequest["decision"]; requestLabel: string; stageNumber: number; reason: string; pending: boolean; error: string;
    onReason: (value: string) => void; onCancel: () => void; onConfirm: () => void;
}
export function DecisionDialog({ decision, requestLabel, stageNumber, reason, pending, error, onReason, onCancel, onConfirm }: IDecisionDialogProps)
{
    const { t, locale } = useI18n();
    const ref = useRef<HTMLDialogElement>(null);
    const reasonRef = useRef<HTMLInputElement>(null);
    const reject = decision === "REJECT";
    const returning = decision === "RETURN";
    const validation = decisionRequestSchema.safeParse({ decision, reason, expectedVersion: 0 });
    const reasonIssue = validation.success ? undefined : validation.error.issues.find((issue) => issue.path[0] === "reason");
    const reasonError = !reasonIssue ? "" : locale === "en" ? reasonIssue.message
        : reason.trim().length > decisionReasonMaximumLength ? t("reviews.ReasonTooLong", { maximum: decisionReasonMaximumLength })
            : reject ? t("reviews.ReasonTooShort") : t("reviews.ACorrectionReasonIsRequired");
    const showReasonError = reason.length > 0 && Boolean(reasonError);
    useEffect(() =>
    {
        const previous = document.activeElement;
        const panel = ref.current;
        panel?.showModal();
        reasonRef.current?.focus();
        return () =>
        {
            panel?.close();
            if (previous instanceof HTMLElement && previous.isConnected) previous.focus();
        };
    }, []);
    return <dialog ref={ref} aria-labelledby="decision-title" aria-describedby="decision-context" onKeyDown={trapDialogTab} onCancel={(event) =>
    {
        event.preventDefault();
        if (!pending) onCancel();
    }} className="m-auto w-[calc(100%-2rem)] max-w-lg rounded-lg border bg-card p-6 text-card-foreground shadow-lg backdrop:bg-foreground/40 motion-safe:animate-in motion-safe:fade-in">
        <form className="space-y-4" onSubmit={(event) =>
        {
            event.preventDefault();
            if (!pending && validation.success) onConfirm();
        }}>
            <h2 id="decision-title" className="text-xl font-semibold">{reject ? t("reviews.RejectRequest") : returning ? t("reviews.ReturnRequest") : t("reviews.ApproveRequest")}</h2>
            <p id="decision-context" className="wrap-anywhere">{requestLabel} · {t("reviews.Stage")} {stageNumber}. {reject ? t("reviews.ThisEndsTheApprovalCycle") : returning ? t("reviews.TheRequesterCanReviseThisRequestResubmissionRestartsReviewWithANewCycle") : t("reviews.YourApprovalIsOneRequiredVote")}</p>
            <label className="block space-y-2"><span>{t("reviews.Reason")} {reject || returning ? t("reviews.Required") : t("reviews.Optional")}</span><Input ref={reasonRef} value={reason} required={reject || returning} aria-invalid={showReasonError} aria-describedby={`decision-reason-help${showReasonError ? " decision-reason-error" : ""}`} disabled={pending} onChange={(event) => onReason(event.target.value)} /></label>
            <p id="decision-reason-help" className="text-sm text-muted-foreground">{reason.trim().length} / {decisionReasonMaximumLength} {t("reviews.CharactersHelp")} {reject ? t("reviews.Minimum10CharactersForRejection") : returning ? t("reviews.ACorrectionReasonIsRequired") : t("reviews.ReasonIsOptional")}</p>
            {showReasonError && <p id="decision-reason-error" role="alert">{reasonError}</p>}
            {error && <p role="alert" className="select-text wrap-anywhere">{error}</p>}
            <div className="flex flex-wrap justify-end gap-3"><Button type="button" className="border px-4 py-2" disabled={pending} onClick={onCancel}>{t("reviews.Cancel")}</Button><Button type="submit" className={reject ? "bg-destructive px-4 py-2 text-destructive-foreground" : "bg-primary px-4 py-2 text-primary-foreground"} disabled={pending || !validation.success}>{pending ? t("reviews.Saving") : reject ? t("reviews.ConfirmRejection") : returning ? t("reviews.ConfirmReturn") : t("reviews.ConfirmApproval")}</Button></div>
        </form>
    </dialog>;
}
