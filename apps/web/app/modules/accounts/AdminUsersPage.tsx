import { UrlParameterNotice } from "~/components/navigation/UrlParameterNotice";
import { useRecoverableSearchParams } from "~/components/navigation/useRecoverableSearchParams";
import { CollectionFilterButton, CollectionFilterChips, CollectionFilterEditor } from "~/components/collections/CollectionFilterControls";
import { ConfigurationReference } from "~/modules/admin/policies/ConfigurationReference";
import { CollectionSearchField } from "~/components/collections/CollectionSearchField";
import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router";
import { ActionButton } from "~/components/actions/ActionButton";
import { PageHeader } from "~/components/layout/PageHeader";
import { RequestCollection } from "~/components/collections/RequestCollection";
import { useSession } from "~/modules/auth/sessionContext";
import { ConfigurationLookup } from "~/modules/admin/policies/ConfigurationLookup";
import { useI18n } from "~/lib/i18n";
import { formatAccountProblem, useAccountDocumentTitle, type AccountProblem } from "./accountPresentation";
import { accountSearchSchema, userRoleSchema } from "@workflow/contracts";
import { searchManagedUsers } from "~/services/adminAccountService";
import { CreateUserDialog } from "./AdminUserForms";
const emptyFilters = { active: "", role: "", department: "" };

const userQueryGroups = ["page", "size", "active", "role", "department", "sort", ["field", "search"]] as const;

function parseUserUrl(params: URLSearchParams)
{
    const active = params.get("active");
    const role = params.get("role");
    const department = params.get("department");
    const search = params.get("search");
    const field = params.get("field") ?? "displayName";
    if (!accountSearchSchema.shape.searchTerm.unwrap().shape.name.safeParse(field).success) return null;
    const parsed = accountSearchSchema.safeParse({
        pageNumber: Number(params.get("page") ?? 1),
        pageSize: Number(params.get("size") ?? 20),
        orderBy: params.get("sort") ?? undefined,
        ...(search ? { searchTerm: { name: field, value: search } } : {}),
        search: [
            ...(active === null ? [] : [{ name: "isActive", condition: "EQUAL", value: active === "true" ? true : active === "false" ? false : null }]),
            ...(role === null ? [] : [{ name: "role", condition: "EQUAL", value: role }]),
            ...(department === null ? [] : [{ name: "departmentId", condition: "EQUAL", value: department }]),
        ],
    });
    return parsed.success ? parsed.data : null;
}

export function AdminUsersPage()
{
    const { generation, user } = useSession();
    const { t, locale } = useI18n();
    useAccountDocumentTitle("account.users.title");
    const admin = !!user?.roles.includes("ADMINISTRATOR");
    const { params, setParams, query, recovered, dismiss } = useRecoverableSearchParams(parseUserUrl, userQueryGroups, `${generation}:${user?.id ?? ""}`, admin);
    const serialized = params.toString(), navigate = useNavigate();
    const [refresh, setRefresh] = useState(0);
    const key = `${generation}:${serialized}:${refresh}`;
    const [state, setState] = useState<{ key: string; result?: Awaited<ReturnType<typeof searchManagedUsers>>; problem?: AccountProblem } | null>(null);
    const [search, setSearch] = useState(params.get("search") ?? "");
    const [create, setCreate] = useState(false);
    const [filtersOpen, setFiltersOpen] = useState(false);
    useEffect(() =>
    {
        setCreate(false); setFiltersOpen(false); setSearch(new URLSearchParams(serialized).get("search") ?? "");
    }, [serialized, generation]);
    useEffect(() =>
    {
        if (!admin || !query) return;
        const controller = new AbortController();
        void searchManagedUsers(query, controller.signal, generation).then((result) =>
        {
            if (!controller.signal.aborted) setState({ key, result });
        }).catch((failure) =>
        {
            if (!controller.signal.aborted) setState({ key, problem: { failure } });
        });
        return () => controller.abort();
    }, [admin, key, query, generation]);
    const current = state?.key === key ? state : null;
    function update(name: string, value: string)
    {
        setParams((previous) =>
        {
            const next = new URLSearchParams(previous); if (value) next.set(name, value); else next.delete(name); if (name !== "page") next.delete("page"); return next;
        });
    }
    const active = params.get("active") ?? "";
    const role = params.get("role") ?? "";
    const department = params.get("department") ?? "";
    const parsedRole = userRoleSchema.safeParse(role);
    const filters = { active, role, department };
    const chips = [
        ...(active ? [{ key: "active", label: t(active === "true" ? "settings.statusActive" : "settings.statusDisabled") }] : []),
        ...(role ? [{ key: "role", label: parsedRole.success ? t(`roles.${parsedRole.data}`) : t("account.users.roleFilter") }] : []),
        ...(department ? [{ key: "department", label: <>{t("admin.department")}: <ConfigurationReference kind="departments" id={department} /></> }] : []),
    ];
    function clearAll()
    {
        setSearch("");
        setParams({});
    }
    return <div className="space-y-6"><PageHeader title={t("account.users.title")} description={t("account.users.description")} actions={admin && <ActionButton variant="primary" onClick={() => setCreate(true)}>{t("account.users.new")}</ActionButton>} />
        {!admin ? <p role="alert">{t("account.adminRequired")}</p> : <>
            <UrlParameterNotice visible={recovered} dismiss={dismiss} />
            <section aria-label={t("admin.searchFilters")} className="space-y-3 rounded-lg border bg-card p-4">
                <form className="flex flex-wrap items-end gap-3" onSubmit={(event) =>
                {
                    event.preventDefault();
                    update("search", search.trim());
                }}>
                    <CollectionSearchField label={t("account.users.search")} value={search} onChange={(event) => setSearch(event.target.value)} />
                    <label className="grid gap-1.5 text-sm font-medium">{t("account.users.searchField")}
                        <select className="min-h-11 rounded-md border bg-background p-2 md:min-h-9" value={params.get("field") ?? "displayName"} onChange={(event) => update("field", event.target.value)}>
                            <option value="displayName">{t("account.displayName")}</option>
                            <option value="email">{t("auth.login.emailLabel")}</option>
                            <option value="email,displayName">{t("account.users.searchEmailName")}</option>
                        </select>
                    </label>
                    <ActionButton type="submit">{t("admin.search")}</ActionButton>
                    <CollectionFilterButton count={chips.length} open={filtersOpen} onOpen={() => setFiltersOpen(true)} />
                    {chips.length === 0 && !params.get("search") && <ActionButton type="button" onClick={clearAll}>{t("admin.resetFilters")}</ActionButton>}
                    <ActionButton type="button" onClick={() => setRefresh((value) => value + 1)}>{t("account.refresh")}</ActionButton>
                </form>
                <CollectionFilterChips onClear={clearAll} chips={[
                    ...(params.get("search") ? [{ key: "search", label: `${t("requests.search")}: ${params.get("search")}`, onRemove: () => update("search", "") }] : []),
                    ...chips.map((chip) => ({ ...chip, onRemove: () => update(chip.key, "") })),
                ]} />
            </section>
            {filtersOpen && <CollectionFilterEditor value={filters} empty={emptyFilters} onClose={() => setFiltersOpen(false)} onApply={(next) =>
            {
                setParams((previous) =>
                {
                    const updated = new URLSearchParams(previous);
                    for (const [name, value] of Object.entries(next))
                    {
                        if (value) updated.set(name, value);
                        else updated.delete(name);
                    }
                    updated.delete("page");
                    return updated;
                });
                setFiltersOpen(false);
            }}>{(draft, setDraft) => <>
                <label className="grid content-start gap-1.5 text-sm">{t("account.users.status")}
                    <select className="min-h-11 rounded-md border bg-background p-2" value={draft.active} onChange={(event) => setDraft({ ...draft, active: event.target.value })}>
                        <option value="">{t("admin.allStatuses")}</option>
                        <option value="true">{t("settings.statusActive")}</option>
                        <option value="false">{t("settings.statusDisabled")}</option>
                    </select>
                </label>
                <label className="grid content-start gap-1.5 text-sm">{t("account.users.roleFilter")}
                    <select className="min-h-11 rounded-md border bg-background p-2" value={draft.role} onChange={(event) => setDraft({ ...draft, role: event.target.value })}>
                        <option value="">{t("account.users.allRoles")}</option>
                        {userRoleSchema.options.map((option) => <option key={option} value={option}>{t(`roles.${option}`)}</option>)}
                    </select>
                </label>
                <ConfigurationLookup kind="departments" label={t("admin.departmentFilter")} optional values={draft.department ? [draft.department] : []} onChange={(ids) => setDraft({ ...draft, department: ids[0] ?? "" })} />
            </>}</CollectionFilterEditor>}
            <RequestCollection items={current?.result?.items ?? []} pagination={current?.result?.pagination ?? null} loading={!current} error={formatAccountProblem(current?.problem, locale)} loadingMessage={t("account.users.loading")} onRetry={() => setRefresh((value) => value + 1)} columns={[t("account.users.column"), t("settings.roles"), t("admin.department"), t("admin.status")]} emptyMessage={t("account.users.empty")} onPageChange={(page) => update("page", String(page))} sort={{ orderBy: params.get("sort") ?? "displayName asc", fields: { [t("account.users.column")]: "displayName" }, onChange: (value) => update("sort", value) }} pageSize={{ value: params.get("size") ?? "20", options: [10, 20, 50, 100], onChange: (value) => update("size", value) }} renderDesktopRow={(item) => <><td className="p-3"><Link className="underline" to={`/admin/users/${item.id}`}>{item.displayName}</Link><p className="text-sm">{item.email}</p></td><td className="p-3">{item.roles.map((role) => t(`roles.${role}`)).join(", ")}</td><td className="p-3">{item.department?.name ?? t("account.users.unassigned")}</td><td className="p-3">{item.isActive ? t("settings.statusActive") : t("settings.statusDisabled")}</td></>} renderMobileCard={(item) => <div className="space-y-2"><Link className="font-medium underline" to={`/admin/users/${item.id}`}>{item.displayName}</Link><p>{item.email}</p><p>{item.roles.map((role) => t(`roles.${role}`)).join(", ")} · {item.isActive ? t("settings.statusActive") : t("settings.statusDisabled")}</p><p>{item.department?.name ?? t("account.user.noDepartment")}</p></div>} />
        </>}{admin && create && <CreateUserDialog key={generation} onClose={() => setCreate(false)} onCreated={(id) => void navigate(`/admin/users/${id}`, { state: { createdId: id, generation } })} />}
    </div>;
}
