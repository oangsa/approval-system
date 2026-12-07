import { useI18n } from "~/lib/i18n";
import { formatMessageFailure, mapErrorCode, type IMessageFailure } from "~/lib/i18n/errors";
import { useEffect, useRef, useState } from "react";
import type { ApprovalTask, BulkDecisionResult } from "@workflow/contracts";
import { ActionButton } from "~/components/actions/ActionButton";
import { CollectionDialog } from "~/components/collections/CollectionDialog";
import { useSession } from "~/modules/auth/sessionContext";
import { ReviewerMutationAttempt } from "~/services/reviewerManagementService";
interface IBulkApprovalPanelProps
{
    tasks: ApprovalTask[]; labels: Record<string, string>; onComplete(): void; onRetry(ids: string[]): void;
}
export function BulkApprovalPanel({ tasks, labels, onComplete, onRetry }: IBulkApprovalPanelProps)
{
    const { t, locale } = useI18n();
    const { generation } = useSession();
    const [confirmation, setConfirmation] = useState<{ tasks: ApprovalTask[]; labels: Record<string, string> } | null>(null);
    const [result, setResult] = useState<{ data: BulkDecisionResult; labels: Record<string, string> } | null>(null);
    const [pending, setPending] = useState(false);
    const [error, setError] = useState<IMessageFailure | null>(null);
    const attempt = useRef(new ReviewerMutationAttempt());
    const active = useRef(true);
    useEffect(() =>
    {
        active.current = true;
        return () =>
        {
            active.current = false;
        };
    }, []);
    async function approve()
    {
        if (!confirmation || pending) return;
        const snapshot = confirmation;
        setPending(true); setError(null);
        try
        {
            const data = await attempt.current.Bulk({ items: snapshot.tasks.map((task) => ({ taskId: task.id, decision: "APPROVE", expectedVersion: task.version })) }, generation);
            if (!active.current) return;
            setResult({ data, labels: snapshot.labels }); setConfirmation(null); onComplete();
        }
        catch (failure)
        {
            if (active.current) setError({ key: "incoming.actionFailed", cause: failure });
        }
        finally
        {
            if (active.current) setPending(false);
        }
    }
    return <div className="space-y-3"><div className="flex flex-wrap items-center gap-3"><p className="text-sm" aria-live="polite">{t("bulk.selected", { count: tasks.length })}</p><ActionButton type="button" variant="primary" disabled={!tasks.length || tasks.length > 25 || pending} onClick={() =>
{
 attempt.current = new ReviewerMutationAttempt(); setError(null); setConfirmation({ tasks, labels });
}}>{t("bulk.approve")}</ActionButton></div>
        {result && <section aria-label={t("bulk.results")} className="space-y-3 rounded-lg border p-4"><p role="status" className="font-medium">{t("bulk.count", { succeeded: result.data.succeeded, failed: result.data.failed })}</p><ul className="space-y-2 text-sm">{result.data.results.map((item) => <li key={item.taskId} className="rounded-md border p-3"><p className="font-medium">{result.labels[item.taskId] ?? t("bulk.task")}</p><p>{item.ok ? t("bulk.recorded") : `${mapErrorCode(item.error.code, locale, item.error.message)} (${item.error.code})`}</p></li>)}</ul>{result.data.failed > 0 && <><p className="text-sm text-muted-foreground">{t("bulk.retryHelp")}</p><ActionButton type="button" onClick={() =>
{
 attempt.current = new ReviewerMutationAttempt(); onRetry(result.data.results.filter((item) => !item.ok).map((item) => item.taskId));
}}>{t("bulk.retry")}</ActionButton></>}</section>}
        {confirmation && <CollectionDialog closeLabel={t("bulk.close")} title={t("bulk.title")} description={t("bulk.description")} onClose={() =>
{
 if (!pending) setConfirmation(null);
}}><div className="space-y-4 p-6"><p className="font-medium">{t("bulk.question", { count: confirmation.tasks.length })}</p><ul className="space-y-1 text-sm">{confirmation.tasks.map((task) => <li key={task.id}>{confirmation.labels[task.id] ?? t("bulk.task")} · {t("bulk.stage", { number: task.stageNumber })}</li>)}</ul>{error && <p role="alert" className="wrap-anywhere">{formatMessageFailure(error, locale)} {t("bulk.recovery")}</p>}<div className="flex flex-wrap justify-end gap-2"><ActionButton type="button" disabled={pending} onClick={() => setConfirmation(null)}>{t("bulk.cancel")}</ActionButton><ActionButton type="button" variant="primary" disabled={pending} onClick={() => void approve()}>{pending ? t("bulk.pending") : t("bulk.confirm")}</ActionButton></div></div></CollectionDialog>}
    </div>;
}
