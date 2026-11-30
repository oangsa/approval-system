import { useEffect, useState } from "react";
import { useSearchParams } from "react-router";
import type { DelegationDTO } from "@workflow/contracts";
import { ActionButton } from "~/components/actions/ActionButton";
import { CollectionDialog } from "~/components/collections/CollectionDialog";
import { RequestCollection } from "~/components/collections/RequestCollection";
import { PageHeader } from "~/components/layout/PageHeader";
import { useSession } from "~/modules/auth/sessionContext";
import { formatReviewerTime, revokeDelegation, reviewerFailure, searchDelegations } from "~/services/reviewerManagementService";
import { DelegationForm } from "./DelegationForm";

export function DelegationsPage()
{
    const { user, generation } = useSession();
    const eligible = !!user?.roles.includes("REVIEWER");
    const [params, setParams] = useSearchParams();
    const serialized = params.toString();
    const [refresh, setRefresh] = useState(0);
    const [state, setState] = useState<{ key: string; data: Awaited<ReturnType<typeof searchDelegations>> | null; error: string } | null>(null);
    const [create, setCreate] = useState(false);
    const [revoke, setRevoke] = useState<DelegationDTO | null>(null);
    const [pending, setPending] = useState(false);
    const [mutationError, setMutationError] = useState("");
    const key = `${generation}:${serialized}:${refresh}`;
    useEffect(() =>
    {
        if (!eligible) return;
        const controller = new AbortController();
        setState({ key, data: null, error: "" });
        const query = { pageNumber: Number(params.get("page") ?? 1), search: params.get("status") ? [{ name: "status", condition: "EQUAL", value: params.get("status") }] : [] };
        void Promise.resolve().then(() => searchDelegations(query, controller.signal, generation)).then((data) =>
{
 if (!controller.signal.aborted) setState({ key, data, error: "" });
}).catch((failure: unknown) =>
{
 if (!controller.signal.aborted) setState({ key, data: null, error: reviewerFailure(failure) });
});
        return () => controller.abort();
    }, [eligible, generation, serialized, refresh, key, params]);
    const current = state?.key === key ? state : null;
    function identity(item: DelegationDTO): string
    {
        return item.originalReviewerId === user?.id ? "Granted by you" : "Delegated to you";
    }
    const controls = (item: DelegationDTO) => <div className="space-y-1"><p className="text-sm">{item.scope.taskIds.length ? `${item.scope.taskIds.length} selected tasks` : "All eligible current and future assignments"}</p>{item.status !== "REVOKED" && (item.originalReviewerId === user?.id || user?.roles.includes("ADMINISTRATOR")) && <ActionButton type="button" onClick={() =>
{
 setRevoke(item); setMutationError("");
}}>Revoke delegation</ActionButton>}</div>;
    async function confirmRevoke()
    {
        if (!revoke || pending) return;
        setPending(true); setMutationError("");
        try
        {
            await revokeDelegation(revoke.id, revoke.version, generation);
            setRevoke(null); setRefresh((value) => value + 1);
        }
        catch (failure)
        {
            setMutationError(reviewerFailure(failure)); setRefresh((value) => value + 1);
        }
        finally
        {
            setPending(false);
        }
    }
    return <div className="space-y-6"><PageHeader title="Delegations" /><p className="max-w-3xl text-sm text-muted-foreground">Delegate eligible review work for a limited time. You retain authority; original reviewer or delegate can cast the slot’s single vote. First valid committed vote wins.</p>
        {!eligible ? <p role="alert">Delegations are available to eligible reviewers.</p> : <><div className="flex flex-wrap items-end justify-between gap-3"><label className="grid gap-1 text-sm">Status<select className="min-h-11 rounded-md border bg-background px-3" value={params.get("status") ?? ""} onChange={(event) => setParams(event.target.value ? { status: event.target.value } : {})}><option value="">All statuses</option>{["ACTIVE", "SCHEDULED", "EXPIRED", "REVOKED"].map((status) => <option key={status} value={status}>{status.charAt(0) + status.slice(1).toLowerCase()}</option>)}</select></label><div className="flex gap-2"><ActionButton type="button" onClick={() => setRefresh((value) => value + 1)}>Refresh</ActionButton><ActionButton type="button" variant="primary" onClick={() => setCreate(true)}>Create delegation</ActionButton></div></div>
            <RequestCollection items={current?.data?.items ?? []} pagination={current?.data?.pagination ?? null} loading={!current || !current.data && !current.error} error={current?.error ?? ""} columns={["Delegation", "Status", "Starts", "Ends", "Scope / actions"]} onRetry={() => setRefresh((value) => value + 1)} onPageChange={(page) => setParams((previous) =>
{
 const next = new URLSearchParams(previous); next.set("page", String(page)); return next;
})} emptyMessage="No delegations found." renderDesktopRow={(item) => <><td className="p-3">{identity(item)}</td><td className="p-3">{item.status}</td><td className="p-3">{formatReviewerTime(item.startsAt)}</td><td className="p-3">{formatReviewerTime(item.endsAt)}</td><td className="p-3">{controls(item)}</td></>} renderMobileCard={(item) => <div className="space-y-2"><p className="font-medium">{identity(item)} · {item.status}</p><p className="text-sm">{formatReviewerTime(item.startsAt)} until {formatReviewerTime(item.endsAt)}</p>{controls(item)}</div>} />
        </>}
        {eligible && create && <DelegationForm key={JSON.stringify([generation, user?.id])} onClose={() => setCreate(false)} onCreated={() =>
{
 setCreate(false); setRefresh((value) => value + 1);
}} />}
        {eligible && revoke && <CollectionDialog closeLabel="Close dialog" title="Revoke delegation" description="The delegate will immediately lose authority granted by this delegation. Other valid assignments remain effective." onClose={() =>
{
 if (!pending) setRevoke(null);
}}><div className="space-y-4 p-6"><p className="text-sm">{identity(revoke)} · Ends {formatReviewerTime(revoke.endsAt)}</p>{mutationError && <p role="alert">{mutationError}</p>}<div className="flex flex-wrap justify-end gap-2"><ActionButton type="button" disabled={pending} onClick={() => setRevoke(null)}>Cancel</ActionButton><ActionButton type="button" variant="danger" disabled={pending || !!mutationError} onClick={() => void confirmRevoke()}>{pending ? "Revoking…" : "Confirm revoke"}</ActionButton></div></div></CollectionDialog>}
    </div>;
}
