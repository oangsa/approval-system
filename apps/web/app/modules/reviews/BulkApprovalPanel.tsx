import { useEffect, useRef, useState } from "react";
import type { ApprovalTask, BulkDecisionResult } from "@workflow/contracts";
import { ActionButton } from "~/components/actions/ActionButton";
import { CollectionDialog } from "~/components/collections/CollectionDialog";
import { useSession } from "~/modules/auth/sessionContext";
import { ReviewerMutationAttempt, reviewerFailure } from "~/services/reviewerManagementService";
interface IBulkApprovalPanelProps
{
    tasks: ApprovalTask[]; queryKey: string; labels: Record<string, string>; onComplete(): void; onRetry(ids: string[]): void;
}
export function BulkApprovalPanel({ tasks, queryKey, labels, onComplete, onRetry }: IBulkApprovalPanelProps)
{
    const { generation } = useSession();
    const [confirmation, setConfirmation] = useState<{ key: string; tasks: ApprovalTask[]; labels: Record<string, string> } | null>(null);
    const [result, setResult] = useState<{ data: BulkDecisionResult; labels: Record<string, string> } | null>(null);
    const [pending, setPending] = useState(false);
    const [error, setError] = useState("");
    const attempt = useRef(new ReviewerMutationAttempt());
    const latestQuery = useRef(queryKey);
    latestQuery.current = queryKey;
    useEffect(() =>
    {
        setConfirmation((previous) => previous?.key === queryKey ? previous : null);
    }, [queryKey]);
    async function approve()
    {
        if (!confirmation || pending || confirmation.key !== queryKey) return;
        const snapshot = confirmation;
        setPending(true); setError("");
        try
        {
            const data = await attempt.current.Bulk({ items: snapshot.tasks.map((task) => ({ taskId: task.id, decision: "APPROVE", expectedVersion: task.version })) }, generation);
            if (latestQuery.current !== snapshot.key) return;
            setResult({ data, labels: snapshot.labels }); setConfirmation(null); onComplete();
        }
        catch (failure)
        {
            if (latestQuery.current === snapshot.key) setError(`${reviewerFailure(failure)} Retry this same confirmation to recover the original batch result.`);
        }
        finally
        {
            setPending(false);
        }
    }
    return <div className="space-y-3"><div className="flex flex-wrap items-center gap-3"><p className="text-sm" aria-live="polite">{tasks.length} selected · maximum 25</p><ActionButton type="button" variant="primary" disabled={!tasks.length || tasks.length > 25 || pending} onClick={() =>
{
 setError(""); setConfirmation({ key: queryKey, tasks, labels });
}}>Approve selected</ActionButton></div>
        {result && <section aria-label="Bulk approval results" className="space-y-3 rounded-lg border p-4"><p role="status" className="font-medium">{result.data.succeeded} approved; {result.data.failed} failed</p><ul className="space-y-2 text-sm">{result.data.results.map((item) => <li key={item.taskId} className="rounded-md border p-3"><p className="font-medium">{result.labels[item.taskId] ?? "Selected review task"}</p><p>{item.ok ? "Approval recorded" : `${item.error.message} (${item.error.code})`}</p></li>)}</ul>{result.data.failed > 0 && <><p className="text-sm text-muted-foreground">Refresh and select only failures still eligible in the current queue. Each retry is a new confirmed action.</p><ActionButton type="button" onClick={() =>
{
 attempt.current = new ReviewerMutationAttempt(); onRetry(result.data.results.filter((item) => !item.ok).map((item) => item.taskId));
}}>Refresh failed tasks for retry</ActionButton></>}</section>}
        {confirmation && confirmation.key === queryKey && <CollectionDialog closeLabel="Close dialog" title="Approve selected tasks" description="Each task is authorized and committed independently. Some tasks may fail without undoing successful approvals." onClose={() =>
{
 if (!pending) setConfirmation(null);
}}><div className="space-y-4 p-6"><p className="font-medium">Approve {confirmation.tasks.length} selected tasks?</p><ul className="space-y-1 text-sm">{confirmation.tasks.map((task) => <li key={task.id}>{confirmation.labels[task.id] ?? "Selected review task"} · Stage {task.stageNumber}</li>)}</ul>{error && <p role="alert" className="text-sm text-destructive">{error}</p>}<div className="flex flex-wrap justify-end gap-2"><ActionButton type="button" disabled={pending} onClick={() => setConfirmation(null)}>Cancel</ActionButton><ActionButton type="button" variant="primary" disabled={pending} onClick={() => void approve()}>{pending ? "Approving…" : "Confirm bulk approval"}</ActionButton></div></div></CollectionDialog>}
    </div>;
}
