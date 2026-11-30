import { useEffect, useState } from "react";
import type { DelegationCandidate, IPageResult } from "@workflow/contracts";
import { Input } from "~/components/ui/input";
import { ActionButton } from "~/components/actions/ActionButton";
import { CollectionDialog } from "~/components/collections/CollectionDialog";
import { RequestCollection } from "~/components/collections/RequestCollection";
import { useSession } from "~/modules/auth/sessionContext";
import { searchDelegationCandidates, reviewerFailure } from "~/services/reviewerManagementService";
import { lookupConfiguration } from "~/services/configurationService";
interface IReviewerPickerProps
{
    value: DelegationCandidate | null; onChange(value: DelegationCandidate | null): void;
    admin?: boolean; taskIds?: string[]; disabled?: boolean;
}
export function ReviewerPicker({ value, onChange, admin = false, taskIds, disabled }: IReviewerPickerProps)
{
    const { generation } = useSession();
    const [open, setOpen] = useState(false);
    const [input, setInput] = useState("");
    const [term, setTerm] = useState("");
    const [page, setPage] = useState(1);
    const [result, setResult] = useState<IPageResult<DelegationCandidate> | null>(null);
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState("");
    const [retry, setRetry] = useState(0);
    const scope = JSON.stringify(taskIds);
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
        setLoading(true); setError(""); setResult(null);
        const request = admin
            ? lookupConfiguration("reviewers", term, page, controller.signal, generation).then((data) => ({ ...data, items: data.items.map((row) => ({ id: row.id, displayName: row.label })) }))
            : searchDelegationCandidates({ pageNumber: page, pageSize: 10, scope: scope ? { taskIds: JSON.parse(scope) as string[] } : {}, ...(term ? { searchTerm: { name: "displayName", value: term } } : {}) }, controller.signal, generation);
        void request.then((data) =>
{
 if (!controller.signal.aborted) setResult(data);
}).catch((failure: unknown) =>
{
 if (!controller.signal.aborted) setError(reviewerFailure(failure));
}).finally(() =>
{
 if (!controller.signal.aborted) setLoading(false);
});
        return () => controller.abort();
    }, [open, term, page, generation, admin, scope, retry]);
    const select = (item: DelegationCandidate) => <ActionButton type="button" disabled={disabled || loading || term !== input.trim()} onClick={() =>
{
 onChange(item); setOpen(false);
}}>Select {item.displayName}</ActionButton>;
    return <div className="space-y-2"><p className="text-sm font-medium">Reviewer</p><p className="text-sm text-muted-foreground">{value?.displayName ?? "No reviewer selected"}</p><div className="flex gap-2"><ActionButton type="button" disabled={disabled} onClick={() => setOpen(true)}>Choose reviewer</ActionButton>{value && <ActionButton type="button" disabled={disabled} onClick={() => onChange(null)}>Clear reviewer</ActionButton>}</div>
        {open && <CollectionDialog closeLabel="Close dialog" title="Choose reviewer" description="Search eligible reviewers. Eligibility is checked again when you submit." onClose={() => setOpen(false)}><div className="space-y-4 p-6"><label className="grid gap-1 text-sm">Search reviewers<Input autoFocus maxLength={100} value={input} onChange={(event) => setInput(event.target.value)} /></label><RequestCollection items={result?.items ?? []} pagination={result?.pagination ?? null} loading={loading} error={error} columns={["Reviewer", "Select"]} onRetry={() => setRetry((value) => value + 1)} onPageChange={setPage} emptyMessage="No eligible reviewers found." renderDesktopRow={(item) => <><td className="p-3">{item.displayName}</td><td className="p-3">{select(item)}</td></>} renderMobileCard={select} /></div></CollectionDialog>}
    </div>;
}
