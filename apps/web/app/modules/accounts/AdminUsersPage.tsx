import { useEffect, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router";
import { ActionButton } from "~/components/actions/ActionButton";
import { Input } from "~/components/ui/input";
import { PageHeader } from "~/components/layout/PageHeader";
import { RequestCollection } from "~/components/collections/RequestCollection";
import { useSession } from "~/modules/auth/sessionContext";
import { ConfigurationLookup } from "~/modules/admin/policies/ConfigurationLookup";
import { useI18n } from "~/lib/i18n";
import { formatAccountProblem, useAccountDocumentTitle, type AccountProblem } from "./accountPresentation";
import { userRoleSchema } from "@workflow/contracts";
import { searchManagedUsers } from "~/services/adminAccountService";
import { CreateUserDialog } from "./AdminUserForms";
export function AdminUsersPage()
{
    const { generation, user } = useSession();
    const { t, locale } = useI18n();
    useAccountDocumentTitle("account.users.title");
    const admin = !!user?.roles.includes("ADMINISTRATOR");
    const [params, setParams] = useSearchParams();
    const serialized = params.toString(), navigate = useNavigate();
    const [refresh, setRefresh] = useState(0);
    const key = `${generation}:${serialized}:${refresh}`;
    const [state, setState] = useState<{ key: string; result?: Awaited<ReturnType<typeof searchManagedUsers>>; problem?: AccountProblem } | null>(null);
    const [search, setSearch] = useState(params.get("search") ?? "");
    const [create, setCreate] = useState(false);
    useEffect(() =>
    {
        setCreate(false); setSearch(new URLSearchParams(serialized).get("search") ?? "");
    }, [serialized, generation]);
    useEffect(() =>
    {
        if (!admin) return;
        const controller = new AbortController(), query = new URLSearchParams(serialized);
        const filters = [
            ...(query.get("active") ? [{ name: "isActive", condition: "EQUAL", value: query.get("active") === "true" }] : []),
            ...(query.get("role") ? [{ name: "role", condition: "EQUAL", value: query.get("role") }] : []),
            ...(query.get("department") ? [{ name: "departmentId", condition: "EQUAL", value: query.get("department") }] : []),
        ];
        void Promise.resolve().then(() => searchManagedUsers({ pageNumber: Number(query.get("page") ?? 1), pageSize: Number(query.get("size") ?? 20), search: filters, ...(query.get("search") ? { searchTerm: { name: query.get("field") ?? "displayName", value: query.get("search") } } : {}), orderBy: query.get("sort") ?? "displayName asc" }, controller.signal, generation)).then((result) =>
        {
            if (!controller.signal.aborted) setState({ key, result });
        }).catch((failure) =>
        {
            if (!controller.signal.aborted) setState({ key, problem: { failure } });
        });
        return () => controller.abort();
    }, [admin, key, serialized, generation]);
    const current = state?.key === key ? state : null;
    function update(name: string, value: string)
    {
        setParams((previous) =>
        {
            const next = new URLSearchParams(previous); if (value) next.set(name, value); else next.delete(name); if (name !== "page") next.delete("page"); return next;
        });
    }
    return <div className="space-y-6"><PageHeader title={t("account.users.title")} description={t("account.users.description")} actions={admin && <ActionButton variant="primary" onClick={() => setCreate(true)}>{t("account.users.new")}</ActionButton>} />
        {!admin ? <p role="alert">{t("account.adminRequired")}</p> : <><form className="flex flex-wrap items-end gap-3" onSubmit={(event) =>
        {
            event.preventDefault(); update("search", search.trim());
        }}><label className="grid gap-1 text-sm">{t("account.users.search")}<Input value={search} onChange={(event) => setSearch(event.target.value)} /></label><label className="grid gap-1 text-sm">{t("account.users.searchField")}<select className="min-h-11 rounded-md border bg-background p-2" value={params.get("field") ?? "displayName"} onChange={(event) => update("field", event.target.value)}><option value="displayName">{t("account.displayName")}</option><option value="email">{t("auth.login.emailLabel")}</option><option value="email,displayName">{t("account.users.searchEmailName")}</option></select></label><ActionButton type="submit">{t("admin.search")}</ActionButton><ActionButton type="button" onClick={() =>
        {
            setSearch(""); setParams({});
        }}>{t("admin.resetFilters")}</ActionButton><ActionButton type="button" onClick={() => setRefresh((value) => value + 1)}>{t("account.refresh")}</ActionButton></form>
            <div className="flex flex-wrap items-end gap-4"><label className="grid gap-1 text-sm">{t("account.users.status")}<select className="min-h-11 rounded-md border bg-background p-2" value={params.get("active") ?? ""} onChange={(event) => update("active", event.target.value)}><option value="">{t("admin.allStatuses")}</option><option value="true">{t("settings.statusActive")}</option><option value="false">{t("settings.statusDisabled")}</option></select></label><label className="grid gap-1 text-sm">{t("account.users.roleFilter")}<select className="min-h-11 rounded-md border bg-background p-2" value={params.get("role") ?? ""} onChange={(event) => update("role", event.target.value)}><option value="">{t("account.users.allRoles")}</option>{userRoleSchema.options.map((role) => <option key={role} value={role}>{t(`roles.${role}`)}</option>)}</select></label><ConfigurationLookup kind="departments" label={t("admin.departmentFilter")} optional values={params.get("department") ? [params.get("department")!] : []} onChange={(ids) => update("department", ids[0] ?? "")} /></div>
            <RequestCollection items={current?.result?.items ?? []} pagination={current?.result?.pagination ?? null} loading={!current} error={formatAccountProblem(current?.problem, locale)} loadingMessage={t("account.users.loading")} onRetry={() => setRefresh((value) => value + 1)} columns={[t("account.users.column"), t("settings.roles"), t("admin.department"), t("admin.status")]} emptyMessage={t("account.users.empty")} onPageChange={(page) => update("page", String(page))} sort={{ orderBy: params.get("sort") ?? "displayName asc", fields: { [t("account.users.column")]: "displayName" }, onChange: (value) => update("sort", value) }} paginationOptions={<label className="flex items-center gap-2 text-sm">{t("admin.rowsPerPage")}<select className="min-h-11 rounded-md border bg-background p-2" value={params.get("size") ?? "20"} onChange={(event) => update("size", event.target.value)}>{[10, 20, 50, 100].map((size) => <option key={size}>{size}</option>)}</select></label>} renderDesktopRow={(item) => <><td className="p-3"><Link className="underline" to={`/admin/users/${item.id}`}>{item.displayName}</Link><p className="text-sm">{item.email}</p></td><td className="p-3">{item.roles.map((role) => t(`roles.${role}`)).join(", ")}</td><td className="p-3">{item.department?.name ?? t("account.users.unassigned")}</td><td className="p-3">{item.isActive ? t("settings.statusActive") : t("settings.statusDisabled")}</td></>} renderMobileCard={(item) => <div className="space-y-2"><Link className="font-medium underline" to={`/admin/users/${item.id}`}>{item.displayName}</Link><p>{item.email}</p><p>{item.roles.map((role) => t(`roles.${role}`)).join(", ")} · {item.isActive ? t("settings.statusActive") : t("settings.statusDisabled")}</p><p>{item.department?.name ?? t("account.user.noDepartment")}</p></div>} />
        </>}{admin && create && <CreateUserDialog key={generation} onClose={() => setCreate(false)} onCreated={(id) => void navigate(`/admin/users/${id}`)} />}
    </div>;
}
