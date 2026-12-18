import { useScopedState } from "~/lib/useScopedState";
import { formatInstantBangkok } from "~/lib/i18n/formatters";
import { useI18n, type TranslationKey } from "~/lib/i18n";
import { formatMessageFailure, type IMessageFailure } from "~/lib/i18n/errors";
import { useEffect, useRef, useState } from "react";
import { createDelegationSchema, type CreateDelegation, type DelegationCandidate } from "@workflow/contracts";
import { isApiFailure } from "~/api/errors";
import { Input } from "~/components/ui/input";
import { ActionButton } from "~/components/actions/ActionButton";
import { CollectionDialog } from "~/components/collections/CollectionDialog";
import { RequestCollection } from "~/components/collections/RequestCollection";
import { useSession } from "~/modules/auth/sessionContext";
import { bangkokInputToUtc, createDelegation, loadDelegationTasks } from "~/services/reviewerManagementService";
import { ReviewerPicker } from "./ReviewerPicker";
interface IDelegationFormProps
{
    onClose(): void; onCreated(): void;
}
export function DelegationForm({ onClose, onCreated }: IDelegationFormProps)
{
    const { t, locale } = useI18n();
    const { generation, user } = useSession();
    const [reviewer, setReviewer] = useState<DelegationCandidate | null>(null);
    const [startsAt, setStartsAt] = useState("");
    const [endsAt, setEndsAt] = useState("");
    const [all, setAll] = useState(true);
    const [selected, setSelected] = useState<string[]>([]);
    const [page, setPage] = useState(1);
    const [retry, setRetry] = useState(0);
    const loadScope = JSON.stringify([all, page, generation, retry]);
    const [tasks, setTasks] = useScopedState<Awaited<ReturnType<typeof loadDelegationTasks>> | null>(loadScope, null);
    const [taskError, setTaskError] = useScopedState<IMessageFailure | null>(loadScope, null);
    const [pending, setPending] = useState(false);
    const [error, setError] = useState<IMessageFailure | null>(null);
    const [fieldError, setFieldError] = useState<TranslationKey | null>(null);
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
        void loadDelegationTasks(page, controller.signal, generation).then((result) =>
{
 if (!controller.signal.aborted) setTasks(result);
}).catch((failure: unknown) =>
{
 if (!controller.signal.aborted) setTaskError({ key: "incoming.actionFailed", cause: failure });
});
        return () => controller.abort();
    }, [all, page, generation, retry, setTaskError, setTasks]);
    async function submit(event: React.FormEvent<HTMLFormElement>)
    {
        event.preventDefault();
        if (pending) return;
        setError(null); setFieldError(null);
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
                setFieldError("incoming.chooseValidStartAndEndTimes");
                return;
            }
            const parsed = createDelegationSchema.safeParse(body);
            if (!parsed.success || new Date(endsAt + ":00+07:00").getTime() <= Date.now())
            {
                setFieldError("incoming.chooseAnEligibleReviewerAFuture");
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
            setError({ key: "incoming.actionFailed", cause: failure });
        }
        finally
        {
            if (active.current) setPending(false);
        }
    }
    return <CollectionDialog closeLabel={t("incoming.closeDialog")} title={t("incoming.createDelegation")} description={t("incoming.originalReviewerAndEligibleDelegateShare")} onClose={() =>
{
 if (!pending) onClose();
}}>
        <form className="space-y-5 p-6" onSubmit={(event) => void submit(event)}>
            <fieldset disabled={pending || !!operation} className="space-y-5">
                <label className="flex items-start gap-2 text-sm"><input type="checkbox" className="mt-1 size-4 accent-primary" checked={all} onChange={(event) =>
{
 setAll(event.target.checked); setSelected([]); setReviewer(null);
}} /><span>{t("incoming.allEligibleAssignmentsIncludingFutureAssignments")}</span></label>
                {!all && <div className="space-y-2"><p className="text-sm">{t("incoming.selectedTasks", { count: selected.length })}</p><RequestCollection items={tasks?.items ?? []} pagination={tasks?.pagination ?? null} loading={!tasks && !taskError} error={formatMessageFailure(taskError, locale)} columns={[t("incoming.requestStage"), t("incoming.select")]} onPageChange={setPage} onRetry={() => setRetry((value) => value + 1)} emptyMessage={t("incoming.noActionableTasksAvailable")} renderDesktopRow={(task) => <><td className="p-3">{tasks?.labels[task.id] ?? t("reviews.RequestDetailsUnavailable")} · {t("bulk.stage", { number: task.stageNumber })}</td><td className="p-3"><input type="checkbox" aria-label={t("incoming.delegateTask", { request: tasks?.labels[task.id] ?? t("bulk.task"), stage: task.stageNumber })} disabled={task.assignedReviewer.id !== user?.id || !selected.includes(task.id) && selected.length >= 100} checked={selected.includes(task.id)} onChange={() =>
{
 setSelected((ids) => ids.includes(task.id) ? ids.filter((id) => id !== task.id) : [...ids, task.id]); setReviewer(null);
}} /></td></>} renderMobileCard={(task) => <label className="flex gap-2"><input type="checkbox" checked={selected.includes(task.id)} disabled={task.assignedReviewer.id !== user?.id || !selected.includes(task.id) && selected.length >= 100} onChange={() =>
{
 setSelected((ids) => ids.includes(task.id) ? ids.filter((id) => id !== task.id) : [...ids, task.id]); setReviewer(null);
}} /><span>{tasks?.labels[task.id] ?? t("reviews.RequestDetailsUnavailable")} · {t("bulk.stage", { number: task.stageNumber })} · {(task.dueAt ? formatInstantBangkok(task.dueAt, locale) : "—")}</span></label>} /></div>}
                <ReviewerPicker value={reviewer} onChange={setReviewer} disabled={pending || !all && !selected.length} taskIds={all ? undefined : selected.length ? selected : undefined} />
                <p className="text-sm text-muted-foreground">{t("incoming.timesBelowUseAsiaBangkokUtc")}</p>
                <div className="grid gap-4 sm:grid-cols-2"><label className="grid gap-1 text-sm">{t("incoming.startsAtBangkok")}<Input type="datetime-local" required value={startsAt} aria-invalid={!!fieldError} aria-describedby="delegation-validation" onChange={(event) => setStartsAt(event.target.value)} /></label><label className="grid gap-1 text-sm">{t("incoming.endsAtBangkok")}<Input type="datetime-local" required value={endsAt} aria-invalid={!!fieldError} aria-describedby="delegation-validation" onChange={(event) => setEndsAt(event.target.value)} /></label></div>
            </fieldset>
            <p id="delegation-validation" role={fieldError ? "alert" : undefined} className="text-sm text-destructive">{fieldError && t(fieldError)}</p>{error && <p role="alert" className="text-sm text-destructive wrap-anywhere">{formatMessageFailure(error, locale)}{operation && ` ${t("incoming.retryCreationRecovery")}`}</p>}
            <div className="flex flex-wrap justify-end gap-2"><ActionButton type="button" disabled={pending} onClick={onClose}>{t("incoming.cancel")}</ActionButton><ActionButton type="submit" variant="primary" disabled={pending || !reviewer || !all && !selected.length}>{pending ? t("incoming.creating") : operation ? t("incoming.retryCreation") : t("incoming.createDelegation")}</ActionButton></div>
        </form>
    </CollectionDialog>;
}
