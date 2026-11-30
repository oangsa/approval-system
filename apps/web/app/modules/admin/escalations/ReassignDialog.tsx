import { useRef, useState } from "react";
import { reassignTaskSchema, type AdminApprovalTaskSummary, type DelegationCandidate } from "@workflow/contracts";
import { ActionButton } from "~/components/actions/ActionButton";
import { CollectionDialog } from "~/components/collections/CollectionDialog";
import { useSession } from "~/modules/auth/sessionContext";
import { ReviewerPicker } from "~/modules/delegations/ReviewerPicker";
import { formatReviewerTime, ReviewerMutationAttempt, reviewerFailure } from "~/services/reviewerManagementService";
interface IReassignDialogProps
{
    task: AdminApprovalTaskSummary; onClose(): void; onSaved(): void;
}
export function ReassignDialog({ task, onClose, onSaved }: IReassignDialogProps)
{
    const { generation } = useSession();
    const [reviewer, setReviewer] = useState<DelegationCandidate | null>(null);
    const [reason, setReason] = useState("");
    const [pending, setPending] = useState(false);
    const [error, setError] = useState("");
    const [stale, setStale] = useState(false);
    const attempt = useRef(new ReviewerMutationAttempt());
    const parsed = reassignTaskSchema.safeParse({ reviewerId: reviewer?.id, reason, expectedVersion: task.version });
    async function submit(event: React.FormEvent<HTMLFormElement>)
    {
        event.preventDefault();
        if (!parsed.success || pending || stale) return;
        setPending(true); setError("");
        try
        {
            await attempt.current.Reassign(task.id, parsed.data, generation);
            onSaved();
        }
        catch (failure)
        {
            setError(reviewerFailure(failure));
            if (failure && typeof failure === "object" && "status" in failure && failure.status === 409) setStale(true);
        }
        finally
        {
            setPending(false);
        }
    }
    return <CollectionDialog closeLabel="Close dialog" title="Reassign reviewer" description="Changes the existing approval slot. Former reviewer and their delegation lose authority for this slot." onClose={() =>
{
 if (!pending) onClose();
}}><form className="space-y-5 p-6" onSubmit={(event) => void submit(event)}><dl className="grid gap-2 text-sm"><div><dt className="text-muted-foreground">Request / stage</dt><dd>{task.requestNumber} · Stage {task.stageNumber} · {task.status}</dd></div><div><dt className="text-muted-foreground">Task version</dt><dd>{task.version}</dd></div><div><dt className="text-muted-foreground">Current reviewer</dt><dd>{task.assignedReviewer.displayName}</dd></div><div><dt className="text-muted-foreground">Preserved deadline</dt><dd>{formatReviewerTime(task.dueAt)}</dd></div></dl><fieldset disabled={pending || stale} className="space-y-4"><ReviewerPicker admin value={reviewer} onChange={setReviewer} disabled={pending || stale} /><label className="grid gap-1 text-sm">Reason (required)<textarea required maxLength={4000} className="min-h-24 rounded-md border bg-background px-3 py-2 focus-visible:outline-2" value={reason} onChange={(event) => setReason(event.target.value)} /></label></fieldset><p className="text-sm text-muted-foreground">Replacement: {reviewer?.displayName ?? "Choose a reviewer"}. Established deadline stays unchanged.</p>{error && <p role="alert" className="text-sm text-destructive">{error}</p>}<div className="flex flex-wrap justify-end gap-2"><ActionButton type="button" disabled={pending} onClick={onClose}>{stale ? "Close and refresh" : "Cancel"}</ActionButton><ActionButton type="submit" variant="primary" disabled={!parsed.success || reviewer?.id === task.assignedReviewer.id || pending || stale}>{pending ? "Reassigning…" : "Confirm reassignment"}</ActionButton></div></form></CollectionDialog>;
}
