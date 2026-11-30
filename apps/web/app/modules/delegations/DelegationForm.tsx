import { useEffect, useRef, useState } from "react";
import { createDelegationSchema, type CreateDelegation, type DelegationCandidate } from "@workflow/contracts";
import { isApiFailure } from "~/api/errors";
import { Input } from "~/components/ui/input";
import { ActionButton } from "~/components/actions/ActionButton";
import { CollectionDialog } from "~/components/collections/CollectionDialog";
import { RequestCollection } from "~/components/collections/RequestCollection";
import { useSession } from "~/modules/auth/sessionContext";
import { bangkokInputToUtc, createDelegation, formatReviewerTime, loadDelegationTasks, reviewerFailure } from "~/services/reviewerManagementService";
import { ReviewerPicker } from "./ReviewerPicker";
interface IDelegationFormProps
{
    onClose(): void; onCreated(): void;
}
export function DelegationForm({ onClose, onCreated }: IDelegationFormProps)
{
    const { generation, user } = useSession();
    const [reviewer, setReviewer] = useState<DelegationCandidate | null>(null);
    const [startsAt, setStartsAt] = useState("");
    const [endsAt, setEndsAt] = useState("");
    const [all, setAll] = useState(true);
    const [selected, setSelected] = useState<string[]>([]);
    const [page, setPage] = useState(1);
    const [tasks, setTasks] = useState<Awaited<ReturnType<typeof loadDelegationTasks>> | null>(null);
    const [taskError, setTaskError] = useState("");
    const [retry, setRetry] = useState(0);
    const [pending, setPending] = useState(false);
    const [error, setError] = useState("");
    const [fieldError, setFieldError] = useState("");
    const [operation, setOperation] = useState<{ body: CreateDelegation; key: string } | null>(null);
    const active = useRef(true);
    useEffect(() =>
    {
        active.current = true;
        return () =>
        {
            active.current = false;
        };
    }, []);
    useEffect(() =>
    {
        if (all) return;
        const controller = new AbortController();
        setTasks(null); setTaskError("");
        void loadDelegationTasks(page, controller.signal, generation).then((result) =>
{
 if (!controller.signal.aborted) setTasks(result);
}).catch((failure: unknown) =>
{
 if (!controller.signal.aborted) setTaskError(reviewerFailure(failure));
});
        return () => controller.abort();
    }, [all, page, generation, retry]);
    async function submit(event: React.FormEvent<HTMLFormElement>)
    {
        event.preventDefault();
        if (pending) return;
        setError(""); setFieldError("");
        let accepted = operation;
        if (!accepted)
        {
            let body: unknown;
            try
            {
                body = { delegateUserId: reviewer?.id, startsAt: bangkokInputToUtc(startsAt), endsAt: bangkokInputToUtc(endsAt), scope: all ? {} : { taskIds: selected } };
            }
            catch
            {
                setFieldError("Choose valid start and end times in Bangkok time.");
                return;
            }
            const parsed = createDelegationSchema.safeParse(body);
            if (!parsed.success || new Date(endsAt + ":00+07:00").getTime() <= Date.now())
            {
                setFieldError("Choose an eligible reviewer, a future end after start, and at least one task for selected scope.");
                return;
            }
            accepted = { body: parsed.data, key: crypto.randomUUID() };
            setOperation(accepted);
        }
        setPending(true);
        try
        {
            await createDelegation(accepted.body, accepted.key, generation);
            if (active.current) onCreated();
        }
        catch (failure)
        {
            if (!active.current) return;
            const rejected = isApiFailure(failure) && [400, 403, 404, 409, 422].includes(failure.status ?? 0);
            if (rejected) setOperation(null);
            setError(`${reviewerFailure(failure)}${rejected ? "" : " Retry to recover this same delegation creation."}`);
        }
        finally
        {
            if (active.current) setPending(false);
        }
    }
    return <CollectionDialog closeLabel="Close dialog" title="Create delegation" description="Original reviewer and eligible delegate share one vote. First valid committed vote wins." onClose={() =>
{
 if (!pending) onClose();
}}>
        <form className="space-y-5 p-6" onSubmit={(event) => void submit(event)}>
            <fieldset disabled={pending || !!operation} className="space-y-5">
                <label className="flex items-start gap-2 text-sm"><input type="checkbox" className="mt-1 size-4 accent-primary" checked={all} onChange={(event) =>
{
 setAll(event.target.checked); setSelected([]); setReviewer(null);
}} /><span>All eligible assignments, including future assignments during this interval</span></label>
                {!all && <div className="space-y-2"><p className="text-sm">Select your actionable tasks. {selected.length} selected (maximum 100).</p><RequestCollection items={tasks?.items ?? []} pagination={tasks?.pagination ?? null} loading={!tasks && !taskError} error={taskError} columns={["Request / stage", "Select"]} onPageChange={setPage} onRetry={() => setRetry((value) => value + 1)} emptyMessage="No actionable tasks available." renderDesktopRow={(task) => <><td className="p-3">{tasks?.labels[task.id]} · Stage {task.stageNumber}</td><td className="p-3"><input type="checkbox" aria-label={`Delegate ${tasks?.labels[task.id]} stage ${task.stageNumber}`} disabled={task.assignedReviewer.id !== user?.id || !selected.includes(task.id) && selected.length >= 100} checked={selected.includes(task.id)} onChange={() =>
{
 setSelected((ids) => ids.includes(task.id) ? ids.filter((id) => id !== task.id) : [...ids, task.id]); setReviewer(null);
}} /></td></>} renderMobileCard={(task) => <label className="flex gap-2"><input type="checkbox" checked={selected.includes(task.id)} disabled={task.assignedReviewer.id !== user?.id || !selected.includes(task.id) && selected.length >= 100} onChange={() =>
{
 setSelected((ids) => ids.includes(task.id) ? ids.filter((id) => id !== task.id) : [...ids, task.id]); setReviewer(null);
}} /><span>{tasks?.labels[task.id]} · Stage {task.stageNumber} · {formatReviewerTime(task.dueAt)}</span></label>} /></div>}
                <ReviewerPicker value={reviewer} onChange={setReviewer} disabled={pending || !all && !selected.length} taskIds={all ? undefined : selected.length ? selected : undefined} />
                <p className="text-sm text-muted-foreground">Times below use Asia/Bangkok (UTC+07:00). Delegation expires automatically; it never extends task deadlines.</p>
                <div className="grid gap-4 sm:grid-cols-2"><label className="grid gap-1 text-sm">Starts at (Bangkok)<Input type="datetime-local" required value={startsAt} aria-invalid={!!fieldError} aria-describedby="delegation-validation" onChange={(event) => setStartsAt(event.target.value)} /></label><label className="grid gap-1 text-sm">Ends at (Bangkok)<Input type="datetime-local" required value={endsAt} aria-invalid={!!fieldError} aria-describedby="delegation-validation" onChange={(event) => setEndsAt(event.target.value)} /></label></div>
            </fieldset>
            <p id="delegation-validation" role={fieldError ? "alert" : undefined} className="text-sm text-destructive">{fieldError}</p>{error && <p role="alert" className="text-sm text-destructive">{error}</p>}
            <div className="flex flex-wrap justify-end gap-2"><ActionButton type="button" disabled={pending} onClick={onClose}>Cancel</ActionButton><ActionButton type="submit" variant="primary" disabled={pending || !reviewer || !all && !selected.length}>{pending ? "Creating…" : operation ? "Retry creation" : "Create delegation"}</ActionButton></div>
        </form>
    </CollectionDialog>;
}
