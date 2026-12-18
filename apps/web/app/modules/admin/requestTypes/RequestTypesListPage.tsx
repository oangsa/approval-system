import { useScopedState } from "~/lib/useScopedState";
import { useEffect, useRef, useState } from "react";
import { Link } from "react-router";
import { Plus } from "lucide-react";
import { adminRequestTypeSearchSchema, resolveLocalizedText, type AdminRequestTypeSearch, type AdminRequestTypeSummary, type IAdminRequestTypeSearchResult } from "@workflow/contracts";
import { ActionButton, actionStyles } from "~/components/actions/ActionButton";
import { trapDialogTab } from "~/components/collections/CollectionDialog";
import { RequestCollection } from "~/components/collections/RequestCollection";
import { fieldClassName } from "~/components/forms/FieldRenderer";
import { PageHeader } from "~/components/layout/PageHeader";
import { CollectionSearchField } from "~/components/collections/CollectionSearchField";
import { CollectionFilterButton, CollectionFilterChips, CollectionFilterEditor } from "~/components/collections/CollectionFilterControls";
import { useSession } from "~/modules/auth/sessionContext";
import { useI18n } from "~/lib/i18n";
import { formatErrorWithRequestId, presentLocalizedFailure } from "~/lib/i18n/errors";
import { RequestTypeActionAttempt, searchAdminRequestTypes, setAdminRequestTypeEnabled } from "~/services/requestTypeService";

interface IRequestTypeFilters
{
    enabled: "all" | "enabled" | "disabled";
    draft: "all" | "draft" | "published";
}

const emptyFilters: IRequestTypeFilters = { enabled: "all", draft: "all" };

export function RequestTypesListPage()
{
    const { user, generation } = useSession();
    const { t, locale } = useI18n();
    const isAdmin = !!user?.roles.includes("ADMINISTRATOR");
    const [searchInput, setSearchInput] = useState("");
    const [term, setTerm] = useState("");
    const [filters, setFilters] = useState(emptyFilters);
    const [filtersOpen, setFiltersOpen] = useState(false);
    const { enabled: enabledFilter, draft: draftFilter } = filters;
    const [orderBy, setOrderBy] = useState<AdminRequestTypeSearch["orderBy"]>("code asc");
    const [pageNumber, setPageNumber] = useState(1);
    const [pageSize, setPageSize] = useState(20);
    const [attempt, setAttempt] = useState(0);
    const loadScope = JSON.stringify([isAdmin, generation, term, enabledFilter, draftFilter, orderBy, pageNumber, pageSize, attempt]);
    const [loading, setLoading] = useScopedState(loadScope, true);
    const [listFailure, setListFailure] = useScopedState<unknown>(loadScope, null);
    const [result, setResult] = useState<IAdminRequestTypeSearchResult | null>(null);
    const [toggleTarget, setToggleTarget] = useState<AdminRequestTypeSummary | null>(null);
    const [toggleBusy, setToggleBusy] = useState(false);
    const [toggleFailure, setToggleFailure] = useState<unknown>(null);
    const toggleDialog = useRef<HTMLDialogElement>(null);
    const attempts = useRef(new RequestTypeActionAttempt());

    useEffect(() =>
    {
        const trimmed = searchInput.trim();
        if (trimmed === term) return;
        const timer = setTimeout(() =>
        {
            setTerm(trimmed);
            setPageNumber(1);
        }, 300);
        return () => clearTimeout(timer);
    }, [searchInput, term]);

    useEffect(() =>
    {
        if (!isAdmin) return;
        const controller = new AbortController();
        const search: AdminRequestTypeSearch["search"] = [];
        if (enabledFilter !== "all") search.push({ name: "isEnabled", condition: "EQUAL", value: enabledFilter === "enabled" });
        if (draftFilter === "draft") search.push({ name: "hasDraft", condition: "EQUAL", value: true });
        if (draftFilter === "published")
        {
            search.push({ name: "isPublished", condition: "EQUAL", value: true });
            search.push({ name: "hasDraft", condition: "EQUAL", value: false });
        }
        const query = adminRequestTypeSearchSchema.parse({
            pageNumber,
            pageSize,
            search,
            ...(term ? { searchTerm: { name: "code,name", value: term } } : {}),
            orderBy,
        });
        searchAdminRequestTypes(query, controller.signal, generation).then((data) =>
        {
            if (!controller.signal.aborted)
            {
                setResult(data);
                setListFailure(null);
            }
        }).catch((failure: unknown) =>
        {
            if (!controller.signal.aborted)
            {
                setListFailure(failure);
            }
        }).finally(() =>
        {
            if (!controller.signal.aborted) setLoading(false);
        });
        return () => controller.abort();
    }, [isAdmin, generation, term, enabledFilter, draftFilter, orderBy, pageNumber, pageSize, attempt, setListFailure, setLoading]);

    useEffect(() =>
    {
        if (!toggleTarget) return;
        const panel = toggleDialog.current;
        const target = document.activeElement instanceof HTMLElement && document.activeElement !== document.body ? document.activeElement : null;
        panel?.showModal();
        return () =>
        {
            panel?.close();
            if (target && target.isConnected && !target.hasAttribute("disabled")) target.focus();
        };
    }, [toggleTarget]);

    if (!isAdmin)
    {
        return <div className="mx-auto max-w-5xl space-y-6">
            <div role="alert" className="space-y-3 rounded-lg border bg-card p-6">
                <p>{t("admin.adminRequired")}</p>
                <Link className="inline-block rounded-md bg-primary px-4 py-2 text-primary-foreground" to="/dashboard">{t("admin.goDashboard")}</Link>
            </div>
        </div>;
    }

    async function confirmToggle(): Promise<void>
    {
        if (!toggleTarget || toggleBusy) return;
        setToggleBusy(true);
        setToggleFailure(null);
        try
        {
            await setAdminRequestTypeEnabled(toggleTarget.id, !toggleTarget.isEnabled, { expectedVersion: toggleTarget.version }, attempts.current, generation);
            attempts.current.Clear();
            setToggleTarget(null);
            setAttempt((value) => value + 1);
        }
        catch (failure: unknown)
        {
            setToggleFailure(failure);
        }
        finally
        {
            setToggleBusy(false);
        }
    }

    const chips = [
        ...(enabledFilter === "all" ? [] : [{ key: "enabled", label: t(enabledFilter === "enabled" ? "admin.enabled" : "admin.disabled") } as const]),
        ...(draftFilter === "all" ? [] : [{ key: "draft", label: t(draftFilter === "draft" ? "admin.hasDraft" : "admin.publishedOnly") } as const]),
    ];
    const filtered = !!term || chips.length > 0;
    const listErrorView = listFailure !== null ? presentLocalizedFailure(listFailure, t("admin.loadTypesFailed"), locale) : null;
    const toggleErrorView = toggleFailure !== null ? presentLocalizedFailure(toggleFailure, t("admin.updateTypeFailed"), locale) : null;
    const toggleError = toggleErrorView ? formatErrorWithRequestId(toggleErrorView.message, toggleErrorView.requestId, locale) : "";

    function clearFilters(): void
    {
        setSearchInput("");
        setTerm("");
        setFilters(emptyFilters);
        setPageNumber(1);
    }

    return <div className="mx-auto max-w-7xl space-y-6">
        <PageHeader
            title={t("admin.requestTypes")}
            description={t("admin.requestTypesDescription")}
            actions={<Link className={actionStyles({ variant: "primary" })} to="/admin/request-types/new"><Plus aria-hidden="true" className="size-4" />{t("admin.newRequestType")}</Link>}
        />
        <section aria-label={t("admin.searchFilters")} className="space-y-3 rounded-lg border bg-card p-4">
            <div className="flex flex-wrap items-end gap-3">
                <CollectionSearchField label={t("admin.search")} value={searchInput} maxLength={100} onChange={(event) => setSearchInput(event.target.value)} placeholder={t("admin.typeCodeOrName")} />
                <CollectionFilterButton count={chips.length} open={filtersOpen} onOpen={() => setFiltersOpen(true)} />
            </div>
            <CollectionFilterChips onClear={clearFilters} chips={[
                ...(term ? [{ key: "search", label: `${t("requests.search")}: ${term}`, onRemove: () =>
                {
                    setSearchInput("");
                    setTerm("");
                    setPageNumber(1);
                } }] : []),
                ...chips.map(({ key, label }) => ({
                    key, label, onRemove: () =>
                    {
                        setFilters({ ...filters, [key]: "all" });
                        setPageNumber(1);
                    },
                })),
            ]} />
        </section>
        {filtersOpen && <CollectionFilterEditor value={filters} empty={emptyFilters} onClose={() => setFiltersOpen(false)} onApply={(next) =>
        {
            setFilters(next);
            setPageNumber(1);
            setFiltersOpen(false);
        }}>{(draft, setDraft) => <>
            <label className="grid gap-1.5 text-sm font-medium">{t("admin.status")}
                <select className={fieldClassName} value={draft.enabled} onChange={(event) => setDraft({ ...draft, enabled: event.target.value as IRequestTypeFilters["enabled"] })}>
                    <option value="all">{t("admin.allStatuses")}</option>
                    <option value="enabled">{t("admin.enabled")}</option>
                    <option value="disabled">{t("admin.disabled")}</option>
                </select>
            </label>
            <label className="grid gap-1.5 text-sm font-medium">{t("admin.draftState")}
                <select className={fieldClassName} value={draft.draft} onChange={(event) => setDraft({ ...draft, draft: event.target.value as IRequestTypeFilters["draft"] })}>
                    <option value="all">{t("admin.allDefinitions")}</option>
                    <option value="draft">{t("admin.hasDraft")}</option>
                    <option value="published">{t("admin.publishedOnly")}</option>
                </select>
            </label>
        </>}</CollectionFilterEditor>}

        <RequestCollection
            items={result?.items ?? []}
            pagination={result?.pagination ?? null}
            loading={loading}
            error={listErrorView?.message ?? ""}
            requestId={listErrorView?.requestId}
            onRetry={() => setAttempt((value) => value + 1)}
            columns={[t("admin.code"), t("admin.name"), t("admin.version"), t("admin.state"), t("admin.monetary"), t("admin.actions")]}
            emptyMessage={filtered ? t("admin.noMatchingTypes") : t("admin.noTypes")}
            emptyAction={filtered ? <ActionButton type="button" onClick={clearFilters}>{t("admin.resetFilters")}</ActionButton> : undefined}
            loadingMessage={t("admin.loadingTypes")}
            sort={{
                orderBy,
                fields: { [t("admin.code")]: "code", [t("admin.name")]: "name" },
                onChange: (nextOrder) =>
                {
                    setOrderBy(nextOrder as AdminRequestTypeSearch["orderBy"]);
                    setPageNumber(1);
                },
            }}
            pageSize={{ value: pageSize, options: [10, 20, 50, 100], onChange: (value) =>
            {
                setPageSize(Number(value));
                setPageNumber(1);
            } }}
            onPageChange={(next) => setPageNumber(next)}
            renderDesktopRow={(item) => <>
                <td className="whitespace-nowrap p-3 font-mono text-xs font-medium">{item.code}</td>
                <td className="p-3">
                    <Link className="font-medium underline-offset-4 hover:underline" to={`/admin/request-types/${item.id}`}>{resolveLocalizedText(item.name, locale)}</Link>
                </td>
                <td className="whitespace-nowrap p-3 tabular-nums text-muted-foreground">{item.publishedVersionNumber ? `v${item.publishedVersionNumber}` : t("admin.unpublished")}{item.hasDraft ? ` · ${t("admin.draft")}` : ""}</td>
                <td className="whitespace-nowrap p-3">{item.isEnabled ? t("admin.enabled") : t("admin.disabled")}</td>
                <td className="whitespace-nowrap p-3 text-muted-foreground">{item.monetary ? item.supportsLineItems ? t("admin.lineItems") : t("admin.directAmount") : t("admin.nonMonetary")}</td>
                <td className="whitespace-nowrap p-3">
                    <div className="flex flex-wrap items-center gap-2">
                        <Link className={actionStyles({ size: "small" })} to={`/admin/request-types/${item.id}`}>{item.hasDraft ? t("admin.editDraft") : t("admin.open")}</Link>
                        <ActionButton type="button" size="small" onClick={() =>
                        {
                            setToggleFailure(null);
                            setToggleTarget(item);
                        }}>{item.isEnabled ? t("admin.disable") : t("admin.enable")}</ActionButton>
                    </div>
                </td>
            </>}
            renderMobileCard={(item) => <div className="space-y-2">
                <div className="flex items-center justify-between gap-2">
                    <span className="font-mono text-xs text-muted-foreground">{item.code}</span>
                    <span className="text-xs font-medium">{item.isEnabled ? t("admin.enabled") : t("admin.disabled")}</span>
                </div>
                <Link className="block font-medium underline-offset-4 hover:underline" to={`/admin/request-types/${item.id}`}>{resolveLocalizedText(item.name, locale)}</Link>
                <p className="text-xs text-muted-foreground">{item.publishedVersionNumber ? `v${item.publishedVersionNumber}` : t("admin.unpublished")}{item.hasDraft ? ` · ${t("admin.draft")}` : ""} · {item.monetary ? item.supportsLineItems ? t("admin.lineItems") : t("admin.directAmount") : t("admin.nonMonetary")}</p>
                <div className="flex flex-wrap gap-2 pt-2">
                    <Link className={actionStyles({ size: "small" })} to={`/admin/request-types/${item.id}`}>{item.hasDraft ? t("admin.editDraft") : t("admin.open")}</Link>
                    <ActionButton type="button" size="small" onClick={() =>
                    {
                        setToggleFailure(null);
                        setToggleTarget(item);
                    }}>{item.isEnabled ? t("admin.disable") : t("admin.enable")}</ActionButton>
                </div>
            </div>}
        />

        {toggleTarget && <dialog ref={toggleDialog} aria-labelledby="toggle-type-title" onKeyDown={trapDialogTab} onCancel={(event) =>
        {
            event.preventDefault();
            if (!toggleBusy) setToggleTarget(null);
        }} className="fixed inset-0 m-auto w-[calc(100%-2rem)] max-w-md space-y-4 rounded-xl border bg-background p-6 text-foreground backdrop:bg-black/50">
            <h2 id="toggle-type-title" className="text-lg font-semibold">{toggleTarget.isEnabled ? t("admin.disableTypeQuestion") : t("admin.enableTypeQuestion")}</h2>
            <p className="text-sm text-muted-foreground">{toggleTarget.isEnabled ? t("admin.disableTypeExplanation") : t("admin.enableTypeExplanation")}</p>
            {toggleError && <p role="alert" className="text-sm text-destructive">{toggleError}</p>}
            <div className="flex justify-end gap-2">
                <ActionButton type="button" variant="outline" disabled={toggleBusy} onClick={() => setToggleTarget(null)}>{t("admin.cancel")}</ActionButton>
                <ActionButton type="button" variant="primary" disabled={toggleBusy} onClick={() => void confirmToggle()}>{toggleBusy ? t("admin.updating") : toggleTarget.isEnabled ? t("admin.confirmDisable") : t("admin.confirmEnable")}</ActionButton>
            </div>
        </dialog>}
    </div>;
}
