import { useScopedState } from "~/lib/useScopedState";
import { useI18n } from "~/lib/i18n";
import { formatMessageFailure, type IMessageFailure } from "~/lib/i18n/errors";
import { useEffect, useState } from "react";
import type { DelegationCandidate, IPageResult } from "@workflow/contracts";
import { Input } from "~/components/ui/input";
import { ActionButton } from "~/components/actions/ActionButton";
import { CollectionDialog } from "~/components/collections/CollectionDialog";
import { RequestCollection } from "~/components/collections/RequestCollection";
import { useSession } from "~/modules/auth/sessionContext";
import { searchDelegationCandidates } from "~/services/reviewerManagementService";
import { lookupConfiguration } from "~/services/configurationService";
interface IReviewerPickerProps
{
    value: DelegationCandidate | null; onChange(value: DelegationCandidate | null): void;
    admin?: boolean; taskIds?: string[]; disabled?: boolean;
}
export function ReviewerPicker({ value, onChange, admin = false, taskIds, disabled }: IReviewerPickerProps)
{
    const { t, locale } = useI18n();
    const { generation } = useSession();
    const [open, setOpen] = useState(false);
    const [input, setInput] = useState("");
    const [term, setTerm] = useState("");
    const [page, setPage] = useState(1);
    const [retry, setRetry] = useState(0);
    const scope = JSON.stringify(taskIds);
    const loadScope = JSON.stringify([open, term, page, generation, admin, scope, retry]);
    const [loading, setLoading] = useScopedState(loadScope, open);
    const [error, setError] = useScopedState<IMessageFailure | null>(loadScope, null);
    const [result, setResult] = useScopedState<IPageResult<DelegationCandidate> | null>(loadScope, null);
    useEffect(() =>
    {
        const timer = setTimeout(() =>
{
 setTerm(input.trim()); setPage(1);
}, 300);
        return () => clearTimeout(timer);
    }, [input]);
    useEffect(() =>
    {
        if (!open) return;
        const controller = new AbortController();
        const request = admin
            ? lookupConfiguration("reviewers", term, page, controller.signal, generation).then((data) => ({ ...data, items: data.items.map((row) => ({ id: row.id, displayName: row.label })) }))
            : searchDelegationCandidates({ pageNumber: page, pageSize: 10, scope: scope ? { taskIds: JSON.parse(scope) as string[] } : {}, ...(term ? { searchTerm: { name: "displayName", value: term } } : {}) }, controller.signal, generation);
        void request.then((data) =>
{
 if (!controller.signal.aborted) setResult(data);
}).catch((failure: unknown) =>
{
 if (!controller.signal.aborted) setError({ key: "incoming.actionFailed", cause: failure });
}).finally(() =>
{
 if (!controller.signal.aborted) setLoading(false);
});
        return () => controller.abort();
    }, [open, term, page, generation, admin, scope, retry, setError, setLoading, setResult]);
    const select = (item: DelegationCandidate) => <ActionButton type="button" disabled={disabled || loading || term !== input.trim()} onClick={() =>
{
 onChange(item); setOpen(false);
}}>{t("incoming.selectReviewer", { name: item.displayName })}</ActionButton>;
    return <div className="space-y-2"><p className="text-sm font-medium">{t("incoming.reviewer")}</p><p className="text-sm text-muted-foreground wrap-anywhere">{value?.displayName ?? t("incoming.noReviewerSelected")}</p><div className="flex flex-wrap gap-2"><ActionButton type="button" disabled={disabled} onClick={() => setOpen(true)}>{t("incoming.chooseReviewer")}</ActionButton>{value && <ActionButton type="button" disabled={disabled} onClick={() => onChange(null)}>{t("incoming.clearReviewer")}</ActionButton>}</div>
        {open && <CollectionDialog closeLabel={t("incoming.closeDialog")} title={t("incoming.chooseReviewer")} description={t("incoming.searchEligibleReviewersEligibilityIsChecked")} onClose={() => setOpen(false)}><div className="space-y-4 p-6"><label className="grid gap-1 text-sm">{t("incoming.searchReviewers")}<Input autoFocus maxLength={100} value={input} onChange={(event) => setInput(event.target.value)} /></label><RequestCollection items={result?.items ?? []} pagination={result?.pagination ?? null} loading={loading} error={formatMessageFailure(error, locale)} columns={[t("incoming.reviewer"), t("incoming.select")]} onRetry={() => setRetry((value) => value + 1)} onPageChange={setPage} emptyMessage={t("incoming.noEligibleReviewersFound")} renderDesktopRow={(item) => <><td className="p-3">{item.displayName}</td><td className="p-3">{select(item)}</td></>} renderMobileCard={select} /></div></CollectionDialog>}
    </div>;
}
