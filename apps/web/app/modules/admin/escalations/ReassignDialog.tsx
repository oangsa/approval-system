import { formatInstantBangkok } from "~/lib/i18n/formatters";
import { useI18n } from "~/lib/i18n";
import { formatMessageFailure, type IMessageFailure } from "~/lib/i18n/errors";
import { useRef, useState } from "react";
import { reassignTaskSchema, type AdminApprovalTaskSummary, type DelegationCandidate } from "@workflow/contracts";
import { ActionButton } from "~/components/actions/ActionButton";
import { CollectionDialog } from "~/components/collections/CollectionDialog";
import { useSession } from "~/modules/auth/sessionContext";
import { ReviewerPicker } from "~/modules/delegations/ReviewerPicker";
import { ReviewerMutationAttempt } from "~/services/reviewerManagementService";
interface IReassignDialogProps
{
    task: AdminApprovalTaskSummary; onClose(): void; onSaved(): void;
}
export function ReassignDialog({ task, onClose, onSaved }: IReassignDialogProps)
{
    const { t, locale } = useI18n();
    const { generation } = useSession();
    const [reviewer, setReviewer] = useState<DelegationCandidate | null>(null);
    const [reason, setReason] = useState("");
    const [pending, setPending] = useState(false);
    const [error, setError] = useState<IMessageFailure | null>(null);
    const [stale, setStale] = useState(false);
    const attempt = useRef(new ReviewerMutationAttempt());
    const parsed = reassignTaskSchema.safeParse({ reviewerId: reviewer?.id, reason, expectedVersion: task.version });
    async function submit(event: React.FormEvent<HTMLFormElement>)
    {
        event.preventDefault();
        if (!parsed.success || pending || stale) return;
        setPending(true); setError(null);
        try
        {
            await attempt.current.Reassign(task.id, parsed.data, generation);
            onSaved();
        }
        catch (failure)
        {
            setError({ key: "incoming.actionFailed", cause: failure });
            if (failure && typeof failure === "object" && "status" in failure && failure.status === 409) setStale(true);
        }
        finally
        {
            setPending(false);
        }
    }
    function handleClose(): void
    {
        if (pending) return;
        if (stale) onSaved();
        else onClose();
    }
    return <CollectionDialog closeLabel={t("incoming.closeDialog")} title={t("incoming.reassignReviewer")} description={t("incoming.changesTheExistingApprovalSlotFormer")} onClose={handleClose}><form className="space-y-5 p-6" onSubmit={(event) => void submit(event)}><dl className="grid gap-2 text-sm"><div><dt className="text-muted-foreground">{t("incoming.requestStage")}</dt><dd>{task.requestNumber} · {t("bulk.stage", { number: task.stageNumber })} · {t(task.status === "WAITING" ? "incoming.waiting" : "incoming.actionable")}</dd></div><div><dt className="text-muted-foreground">{t("incoming.taskVersion")}</dt><dd>{task.version}</dd></div><div><dt className="text-muted-foreground">{t("incoming.currentReviewer")}</dt><dd>{task.assignedReviewer.displayName}</dd></div><div><dt className="text-muted-foreground">{t("incoming.preservedDeadline")}</dt><dd>{task.dueAt ? <>{formatInstantBangkok(task.dueAt, locale)} ({t("timezone.bangkok")})</> : "—"}</dd></div></dl><fieldset disabled={pending || stale} className="space-y-4"><ReviewerPicker admin value={reviewer} onChange={setReviewer} disabled={pending || stale} /><label className="grid gap-1 text-sm">{t("incoming.reasonRequired")}<textarea required maxLength={4000} className="min-h-24 rounded-md border bg-background px-3 py-2 focus-visible:outline-2" value={reason} onChange={(event) => setReason(event.target.value)} /></label></fieldset><p className="text-sm text-muted-foreground">{t("incoming.replacement", { name: reviewer?.displayName ?? t("incoming.chooseAReviewer") })}</p>{error && <p role="alert" className="text-sm text-destructive wrap-anywhere">{formatMessageFailure(error, locale)}</p>}<div className="flex flex-wrap justify-end gap-2"><ActionButton type="button" disabled={pending} onClick={handleClose}>{stale ? t("incoming.closeAndRefresh") : t("incoming.cancel")}</ActionButton><ActionButton type="submit" variant="primary" disabled={!parsed.success || reviewer?.id === task.assignedReviewer.id || pending || stale}>{pending ? t("incoming.reassigning") : t("incoming.confirmReassignment")}</ActionButton></div></form></CollectionDialog>;
}
