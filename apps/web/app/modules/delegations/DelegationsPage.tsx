import { formatInstantBangkok } from "~/lib/i18n/formatters";
import { useI18n } from "~/lib/i18n";
import { formatMessageFailure, type IMessageFailure } from "~/lib/i18n/errors";
import { useEffect, useMemo, useRef, useState } from "react";
import { useSearchParams } from "react-router";
import { delegationSearchSchema, type DelegationDTO } from "@workflow/contracts";
import { TriangleAlert, X } from "lucide-react";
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

const urlParameters = {
    pageNumber: "page",
    pageSize: "pageSize",
    orderBy: "sort",
    search: "status",
};

function readDelegationQuery(serialized: string)
{
    const params = new URLSearchParams(serialized);
    const page = params.get(urlParameters.pageNumber);
    const pageSize = params.get(urlParameters.pageSize);
    const status = params.get(urlParameters.search);
    const parsed = delegationSearchSchema.safeParse({
        pageNumber: page === null ? undefined : Number(page),
        pageSize: pageSize === null ? undefined : Number(pageSize),
        orderBy: params.get(urlParameters.orderBy) ?? undefined,
        search: status === null ? [] : [{ name: "status", condition: "EQUAL", value: status }],
    });
    const invalidFields = new Set(parsed.success ? [] : parsed.error.issues.map((issue) => issue.path[0]));
    for (const [field, parameter] of Object.entries(urlParameters))
    {
        if (params.getAll(parameter).length > 1) invalidFields.add(field);
    }
    return { query: parsed.success && invalidFields.size === 0 ? parsed.data : null, invalidFields };
}

export function DelegationsPage()
{
    const { t, locale } = useI18n();
    const { user, generation } = useSession();
    const eligible = !!user?.roles.includes("REVIEWER");
    const [params, setParams] = useSearchParams();
    const serialized = params.toString();
    const criteria = useMemo(() => readDelegationQuery(serialized), [serialized]);
    const filterStatus = criteria.query ? params.get(urlParameters.search) ?? "" : "";
    const [refresh, setRefresh] = useState(0);
    const [state, setState] = useState<{ key: string; data: Awaited<ReturnType<typeof searchDelegations>> | null; error: IMessageFailure | null } | null>(null);
    const [filtersOpen, setFiltersOpen] = useState(false);
    const [create, setCreate] = useState(false);
    const [revoke, setRevoke] = useState<DelegationDTO | null>(null);
    const [pending, setPending] = useState(false);
    const [mutationError, setMutationError] = useState<IMessageFailure | null>(null);
    const identityScope = `${generation}:${user?.id ?? ""}`;
    const scope = `${identityScope}:${refresh}`;
    const key = `${scope}:${serialized}`;
    const recoveredKey = useRef("");
    const previousValid = useRef<{ scope: string; search: string } | null>(null);
    const [noticeScope, setNoticeScope] = useState<string | null>(null);
    useEffect(() =>
    {
        if (!eligible) return;
        if (!criteria.query)
        {
            const previous = new URLSearchParams(previousValid.current?.scope === identityScope ? previousValid.current.search : "");
            const corrected = new URLSearchParams(serialized);
            for (const [field, parameter] of Object.entries(urlParameters))
            {
                if (!criteria.invalidFields.has(field)) continue;
                const value = previous.get(parameter);
                if (value === null) corrected.delete(parameter); else corrected.set(parameter, value);
            }
            setNoticeScope(identityScope);
            setParams(corrected, { replace: true });
            return;
        }
        previousValid.current = { scope: identityScope, search: serialized };
        const controller = new AbortController();
        setState({ key, data: null, error: null });
        void searchDelegations(criteria.query, controller.signal, generation).then((data) =>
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
    }, [criteria, eligible, generation, identityScope, key, scope, serialized, setParams]);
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
            {noticeScope === identityScope && <div className="flex items-center justify-between gap-3 rounded-lg border bg-card px-4 py-2">
                <p role="status" className="flex min-w-0 items-center gap-2 text-sm">
                    <TriangleAlert aria-hidden="true" className="size-4 shrink-0 text-muted-foreground" />
                    {t("incoming.delegationInvalidParameters")}
                </p>
                <ActionButton type="button" variant="ghost" size="icon" aria-label={t("incoming.dismissNotice")} onClick={() => setNoticeScope(null)}>
                    <X aria-hidden="true" className="size-4" />
                </ActionButton>
            </div>}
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
                mobileSortHeader sort={criteria.query ? { orderBy: criteria.query.orderBy, fields: { [t("incoming.starts")]: "startsAt", [t("incoming.ends")]: "endsAt" }, onChange: (value) => update("sort", value) } : undefined}
                pageSize={{ value: pageSize, options: pageSizes, onChange: (value) => update("pageSize", value) }} emptyMessage={t("incoming.noDelegationsFound")} renderDesktopRow={(item) => <><td className="p-3">{identity(item)}</td><td className="p-3">{t(statusLabels[item.status])}</td><td className="p-3">{(item.startsAt ? formatInstantBangkok(item.startsAt, locale) : "—")}</td><td className="p-3">{(item.endsAt ? formatInstantBangkok(item.endsAt, locale) : "—")}</td><td className="p-3">{controls(item)}</td></>} renderMobileCard={(item) => <div className="space-y-2"><p className="font-medium">{identity(item)} · {t(statusLabels[item.status])}</p><p className="text-sm">{(item.startsAt ? formatInstantBangkok(item.startsAt, locale) : "—")} {t("incoming.until")} {(item.endsAt ? formatInstantBangkok(item.endsAt, locale) : "—")}</p>{controls(item)}</div>} />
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
