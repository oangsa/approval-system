import { useScopedState } from "~/lib/useScopedState";
import { FeedbackNotice } from "~/components/feedback/FeedbackNotice";
import { UrlParameterNotice } from "~/components/navigation/UrlParameterNotice";
import { useRecoverableSearchParams } from "~/components/navigation/useRecoverableSearchParams";
import { formatInstantBangkok } from "~/lib/i18n/formatters";
import { useI18n } from "~/lib/i18n";
import { formatMessageFailure, type IMessageFailure } from "~/lib/i18n/errors";
import { useEffect, useRef, useState } from "react";
import { delegationSearchSchema, type DelegationDTO } from "@workflow/contracts";
import { ActionButton } from "~/components/actions/ActionButton";
import { CollectionFilterButton, CollectionFilterChips, CollectionFilterEditor } from "~/components/collections/CollectionFilterControls";
import { fieldClassName } from "~/components/forms/FieldRenderer";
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

const queryParameters = ["page", "pageSize", "sort", "status"] as const;

function readDelegationQuery(params: URLSearchParams)
{
    const status = params.get("status");
    const parsed = delegationSearchSchema.safeParse({
        pageNumber: Number(params.get("page") ?? 1),
        pageSize: Number(params.get("pageSize") ?? 20),
        orderBy: params.get("sort") ?? undefined,
        search: status === null ? [] : [{ name: "status", condition: "EQUAL", value: status }],
    });
    return parsed.success ? parsed.data : null;
}

export function DelegationsPage()
{
    const { t, locale } = useI18n();
    const { user, generation } = useSession();
    const eligible = !!user?.roles.includes("REVIEWER");
    const identityScope = `${generation}:${user?.id ?? ""}`;
    const { params, setParams, query, recovered, dismiss } = useRecoverableSearchParams(readDelegationQuery, queryParameters, identityScope, eligible);
    const serialized = params.toString();
    const filterStatus = query ? params.get("status") ?? "" : "";
    const [refresh, setRefresh] = useState(0);
    const [filtersOpen, setFiltersOpen] = useState(false);
    const [create, setCreate] = useState(false);
    const [revoke, setRevoke] = useState<DelegationDTO | null>(null);
    const [pending, setPending] = useState(false);
    const [confirmation, setConfirmation] = useState<{ scope: string; key: "incoming.delegationCreated" | "incoming.delegationRevoked" } | null>(null);
    const [mutationError, setMutationError] = useState<IMessageFailure | null>(null);
    const scope = `${identityScope}:${refresh}`;
    const key = `${scope}:${serialized}`;
    const [state, setState] = useScopedState<{ key: string; data: Awaited<ReturnType<typeof searchDelegations>> | null; error: IMessageFailure | null } | null>(key, null);
    const recoveredKey = useRef("");
    useEffect(() =>
    {
        if (!eligible || !query) return;
        const controller = new AbortController();
        void searchDelegations(query, controller.signal, generation).then((data) =>
        {
            if (controller.signal.aborted) return;
            const lastPage = Math.max(1, data.pagination.totalPages);
            if (!data.items.length && data.pagination.currentPage > lastPage && recoveredKey.current !== key)
            {
                const next = new URLSearchParams(serialized);
                if (lastPage === 1) next.delete("page"); else next.set("page", String(lastPage));
                recoveredKey.current = `${scope}:${next.toString()}`;
                setParams(next, { replace: true });
                return;
            }
            recoveredKey.current = "";
            setState({ key, data, error: null });
        }).catch((failure: unknown) =>
        {
            if (!controller.signal.aborted) setState({ key, data: null, error: { key: "incoming.actionFailed", cause: failure } });
        });
        return () => controller.abort();
    }, [eligible, generation, key, query, scope, serialized, setParams, setState]);
    const current = state?.key === key ? state : null;
    const pageSize = current?.data?.pagination.pageSize ?? 20;
    const pageSizes = [...new Set([10, 20, 50, 100, pageSize])].sort((first, second) => first - second);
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
            setRevoke(null);
            setConfirmation({ scope: identityScope, key: "incoming.delegationRevoked" });
            setRefresh((value) => value + 1);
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
    function update(name: string, value: string)
    {
        setParams((previous) =>
        {
            const next = new URLSearchParams(previous);
            if (value) next.set(name, value); else next.delete(name);
            if (name !== "page") next.delete("page");
            return next;
        });
    }
    const filterLabel = Object.entries(statusLabels).find(([value]) => value === filterStatus)?.[1];
    return <div className="space-y-6">
        <PageHeader title={t("incoming.delegations")} description={t("incoming.delegateEligibleReviewWorkForA")} actions={eligible && <>
            <ActionButton type="button" onClick={() => setRefresh((value) => value + 1)}>{t("incoming.refresh")}</ActionButton>
            <ActionButton type="button" variant="primary" onClick={() => setCreate(true)}>{t("incoming.createDelegation")}</ActionButton>
        </>} />
        {!eligible ? <p role="alert">{t("incoming.delegationsAreAvailableToEligibleReviewers")}</p> : <>
            <UrlParameterNotice visible={recovered} dismiss={dismiss} />
            {confirmation?.scope === identityScope && <FeedbackNotice tone="success" onDismiss={() => setConfirmation(null)}>
                {t(confirmation.key)}
            </FeedbackNotice>}
            <section aria-label={t("requests.searchFilters")} className="space-y-4 rounded-lg border bg-card p-4">
                <CollectionFilterButton count={filterStatus ? 1 : 0} open={filtersOpen} onOpen={() => setFiltersOpen(true)} />
                <CollectionFilterChips onClear={() => update("status", "")} chips={filterStatus ? [{
                    key: "status",
                    label: filterLabel ? t(filterLabel) : t("incoming.status"),
                    onRemove: () => update("status", ""),
                }] : []} />
            </section>
            {filtersOpen && <CollectionFilterEditor value={filterStatus} empty="" onClose={() => setFiltersOpen(false)} onApply={(value) =>
            {
                update("status", value);
                setFiltersOpen(false);
            }}>
                {(value, setValue) => <label className="grid gap-1 text-sm">
                    {t("incoming.status")}
                    <select className={fieldClassName} value={value} onChange={(event) => setValue(event.target.value)}>
                        <option value="">{t("incoming.allStatuses")}</option>
                        {Object.entries(statusLabels).map(([status, label]) => <option key={status} value={status}>{t(label)}</option>)}
                    </select>
                </label>}
            </CollectionFilterEditor>}
            <RequestCollection items={current?.data?.items ?? []} pagination={current?.data?.pagination ?? null}
                loading={!current || !current.data && !current.error} error={formatMessageFailure(current?.error, locale)}
                columns={[t("incoming.delegation"), t("incoming.status"), t("incoming.starts"), t("incoming.ends"), t("incoming.scopeActions")]}
                onRetry={() => setRefresh((value) => value + 1)} onPageChange={(page) => update("page", String(page))}
                mobileSortHeader sort={query ? { orderBy: query.orderBy, fields: { [t("incoming.starts")]: "startsAt", [t("incoming.ends")]: "endsAt" }, onChange: (value) => update("sort", value) } : undefined}
                pageSize={{ value: pageSize, options: pageSizes, onChange: (value) => update("pageSize", value) }} emptyMessage={t("incoming.noDelegationsFound")} renderDesktopRow={(item) => <><td className="p-3">{identity(item)}</td><td className="p-3">{t(statusLabels[item.status])}</td><td className="p-3">{(item.startsAt ? formatInstantBangkok(item.startsAt, locale) : "—")}</td><td className="p-3">{(item.endsAt ? formatInstantBangkok(item.endsAt, locale) : "—")}</td><td className="p-3">{controls(item)}</td></>} renderMobileCard={(item) => <div className="space-y-2"><p className="font-medium">{identity(item)} · {t(statusLabels[item.status])}</p><p className="text-sm">{(item.startsAt ? formatInstantBangkok(item.startsAt, locale) : "—")} {t("incoming.until")} {(item.endsAt ? formatInstantBangkok(item.endsAt, locale) : "—")}</p>{controls(item)}</div>} />
        </>}
        {eligible && create && <DelegationForm key={JSON.stringify([generation, user?.id])} onClose={() => setCreate(false)} onCreated={() =>
        {
            setCreate(false);
            setConfirmation({ scope: identityScope, key: "incoming.delegationCreated" });
            setRefresh((value) => value + 1);
        }} />}
        {eligible && revoke && <CollectionDialog closeLabel={t("incoming.closeDialog")} title={t("incoming.revokeDelegation")} description={t("incoming.theDelegateWillImmediatelyLoseAuthority")} onClose={() =>
{
 if (!pending) setRevoke(null);
}}><div className="space-y-4 p-6"><p className="text-sm">{identity(revoke)} · {t("incoming.ends")} {(revoke.endsAt ? formatInstantBangkok(revoke.endsAt, locale) : "—")}</p>{mutationError && <p role="alert">{formatMessageFailure(mutationError, locale)}</p>}<div className="flex flex-wrap justify-end gap-2"><ActionButton type="button" disabled={pending} onClick={() => setRevoke(null)}>{t("incoming.cancel")}</ActionButton><ActionButton type="button" variant="danger" disabled={pending || !!mutationError} onClick={() => void confirmRevoke()}>{pending ? t("incoming.revoking") : t("incoming.confirmRevoke")}</ActionButton></div></div></CollectionDialog>}
    </div>;
}
