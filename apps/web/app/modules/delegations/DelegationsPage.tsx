import { formatInstantBangkok } from "~/lib/i18n/formatters";
import { useI18n } from "~/lib/i18n";
import { formatMessageFailure, type IMessageFailure } from "~/lib/i18n/errors";
import { useEffect, useState } from "react";
import { useSearchParams } from "react-router";
import type { DelegationDTO } from "@workflow/contracts";
import { ActionButton } from "~/components/actions/ActionButton";
import { CollectionDialog } from "~/components/collections/CollectionDialog";
import { RequestCollection } from "~/components/collections/RequestCollection";
import { PageHeader } from "~/components/layout/PageHeader";
import { useSession } from "~/modules/auth/sessionContext";
import { revokeDelegation, searchDelegations } from "~/services/reviewerManagementService";
import { DelegationForm } from "./DelegationForm";

const statusLabels = {
    ACTIVE: "incoming.active",
    SCHEDULED: "incoming.scheduled",
    EXPIRED: "incoming.expired",
    REVOKED: "incoming.revoked",
} as const;

export function DelegationsPage()
{
    const { t, locale } = useI18n();
    const { user, generation } = useSession();
    const eligible = !!user?.roles.includes("REVIEWER");
    const [params, setParams] = useSearchParams();
    const serialized = params.toString();
    const [refresh, setRefresh] = useState(0);
    const [state, setState] = useState<{ key: string; data: Awaited<ReturnType<typeof searchDelegations>> | null; error: IMessageFailure | null } | null>(null);
    const [create, setCreate] = useState(false);
    const [revoke, setRevoke] = useState<DelegationDTO | null>(null);
    const [pending, setPending] = useState(false);
    const [mutationError, setMutationError] = useState<IMessageFailure | null>(null);
    const key = `${generation}:${serialized}:${refresh}`;
    useEffect(() =>
    {
        if (!eligible) return;
        const controller = new AbortController();
        setState({ key, data: null, error: null });
        const query = { pageNumber: Number(params.get("page") ?? 1), search: params.get("status") ? [{ name: "status", condition: "EQUAL", value: params.get("status") }] : [] };
        void Promise.resolve().then(() => searchDelegations(query, controller.signal, generation)).then((data) =>
{
 if (!controller.signal.aborted) setState({ key, data, error: null });
}).catch((failure: unknown) =>
{
 if (!controller.signal.aborted) setState({ key, data: null, error: { key: "incoming.actionFailed", cause: failure } });
});
        return () => controller.abort();
    }, [eligible, generation, serialized, refresh, key, params]);
    const current = state?.key === key ? state : null;
    function identity(item: DelegationDTO): string
    {
        return item.originalReviewerId === user?.id ? t("incoming.grantedByYou") : t("incoming.delegatedToYou");
    }
    const controls = (item: DelegationDTO) => <div className="space-y-1"><p className="text-sm">{item.scope.taskIds.length ? t("incoming.selectedCount", { count: item.scope.taskIds.length }) : t("incoming.allEligibleCurrentAndFutureAssignments")}</p>{item.status !== "REVOKED" && (item.originalReviewerId === user?.id || user?.roles.includes("ADMINISTRATOR")) && <ActionButton type="button" onClick={() =>
{
 setRevoke(item); setMutationError(null);
}}>{t("incoming.revokeDelegation")}</ActionButton>}</div>;
    async function confirmRevoke()
    {
        if (!revoke || pending) return;
        setPending(true); setMutationError(null);
        try
        {
            await revokeDelegation(revoke.id, revoke.version, generation);
            setRevoke(null); setRefresh((value) => value + 1);
        }
        catch (failure)
        {
            setMutationError({ key: "incoming.actionFailed", cause: failure }); setRefresh((value) => value + 1);
        }
        finally
        {
            setPending(false);
        }
    }
    return <div className="space-y-6"><PageHeader title={t("incoming.delegations")} /><p className="max-w-3xl text-sm text-muted-foreground">{t("incoming.delegateEligibleReviewWorkForA")}</p>
        {!eligible ? <p role="alert">{t("incoming.delegationsAreAvailableToEligibleReviewers")}</p> : <><div className="flex flex-wrap items-end justify-between gap-3"><label className="grid gap-1 text-sm">{t("incoming.status")}<select className="min-h-11 rounded-md border bg-background px-3" value={params.get("status") ?? ""} onChange={(event) => setParams(event.target.value ? { status: event.target.value } : {})}><option value="">{t("incoming.allStatuses")}</option>{Object.entries(statusLabels).map(([status, label]) => <option key={status} value={status}>{t(label)}</option>)}</select></label><div className="flex flex-wrap gap-2"><ActionButton type="button" onClick={() => setRefresh((value) => value + 1)}>{t("incoming.refresh")}</ActionButton><ActionButton type="button" variant="primary" onClick={() => setCreate(true)}>{t("incoming.createDelegation")}</ActionButton></div></div>
            <RequestCollection items={current?.data?.items ?? []} pagination={current?.data?.pagination ?? null} loading={!current || !current.data && !current.error} error={formatMessageFailure(current?.error, locale)} columns={[t("incoming.delegation"), t("incoming.status"), t("incoming.starts"), t("incoming.ends"), t("incoming.scopeActions")]} onRetry={() => setRefresh((value) => value + 1)} onPageChange={(page) => setParams((previous) =>
{
 const next = new URLSearchParams(previous); next.set("page", String(page)); return next;
})} emptyMessage={t("incoming.noDelegationsFound")} renderDesktopRow={(item) => <><td className="p-3">{identity(item)}</td><td className="p-3">{t(statusLabels[item.status])}</td><td className="p-3">{(item.startsAt ? formatInstantBangkok(item.startsAt, locale) : "—")}</td><td className="p-3">{(item.endsAt ? formatInstantBangkok(item.endsAt, locale) : "—")}</td><td className="p-3">{controls(item)}</td></>} renderMobileCard={(item) => <div className="space-y-2"><p className="font-medium">{identity(item)} · {t(statusLabels[item.status])}</p><p className="text-sm">{(item.startsAt ? formatInstantBangkok(item.startsAt, locale) : "—")} {t("incoming.until")} {(item.endsAt ? formatInstantBangkok(item.endsAt, locale) : "—")}</p>{controls(item)}</div>} />
        </>}
        {eligible && create && <DelegationForm key={JSON.stringify([generation, user?.id])} onClose={() => setCreate(false)} onCreated={() =>
{
 setCreate(false); setRefresh((value) => value + 1);
}} />}
        {eligible && revoke && <CollectionDialog closeLabel={t("incoming.closeDialog")} title={t("incoming.revokeDelegation")} description={t("incoming.theDelegateWillImmediatelyLoseAuthority")} onClose={() =>
{
 if (!pending) setRevoke(null);
}}><div className="space-y-4 p-6"><p className="text-sm">{identity(revoke)} · {t("incoming.ends")} {(revoke.endsAt ? formatInstantBangkok(revoke.endsAt, locale) : "—")}</p>{mutationError && <p role="alert">{formatMessageFailure(mutationError, locale)}</p>}<div className="flex flex-wrap justify-end gap-2"><ActionButton type="button" disabled={pending} onClick={() => setRevoke(null)}>{t("incoming.cancel")}</ActionButton><ActionButton type="button" variant="danger" disabled={pending || !!mutationError} onClick={() => void confirmRevoke()}>{pending ? t("incoming.revoking") : t("incoming.confirmRevoke")}</ActionButton></div></div></CollectionDialog>}
    </div>;
}
