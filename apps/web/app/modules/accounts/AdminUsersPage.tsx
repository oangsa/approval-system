import { useEffect, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router";
import { ActionButton } from "~/components/actions/ActionButton";
import { Input } from "~/components/ui/input";
import { PageHeader } from "~/components/layout/PageHeader";
import { RequestCollection } from "~/components/collections/RequestCollection";
import { useSession } from "~/modules/auth/sessionContext";
import { ConfigurationLookup } from "~/modules/admin/policies/ConfigurationLookup";
import { accountFailure } from "~/services/accountService";
import { searchManagedUsers } from "~/services/adminAccountService";
import { CreateUserDialog } from "./AdminUserForms";
export function AdminUsersPage()
{
    const { generation, user } = useSession();
    const admin = !!user?.roles.includes("ADMINISTRATOR");
    const [params, setParams] = useSearchParams();
    const serialized = params.toString(), navigate = useNavigate();
    const [refresh, setRefresh] = useState(0);
    const key = `${generation}:${serialized}:${refresh}`;
    const [state, setState] = useState<{ key: string; result?: Awaited<ReturnType<typeof searchManagedUsers>>; error?: string } | null>(null);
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
            if (!controller.signal.aborted) setState({ key, error: accountFailure(failure) });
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
    return <div className="space-y-6"><PageHeader title="User management" description="Account metadata and trusted membership. Request content permissions remain resource-specific." actions={admin && <ActionButton variant="primary" onClick={() => setCreate(true)}>New user</ActionButton>} />
        {!admin ? <p role="alert">Administrator access required.</p> : <><form className="flex flex-wrap items-end gap-3" onSubmit={(event) =>
        {
            event.preventDefault(); update("search", search.trim());
        }}><label className="grid gap-1 text-sm">Search users<Input value={search} onChange={(event) => setSearch(event.target.value)} /></label><label className="grid gap-1 text-sm">Search field<select className="min-h-11 rounded-md border bg-background p-2" value={params.get("field") ?? "displayName"} onChange={(event) => update("field", event.target.value)}><option value="displayName">Display name</option><option value="email">Email</option><option value="email,displayName">Email or display name</option></select></label><ActionButton type="submit">Search</ActionButton><ActionButton type="button" onClick={() =>
        {
            setSearch(""); setParams({});
        }}>Reset filters</ActionButton><ActionButton type="button" onClick={() => setRefresh((value) => value + 1)}>Refresh</ActionButton></form>
            <div className="flex flex-wrap items-end gap-4"><label className="grid gap-1 text-sm">Account status<select className="min-h-11 rounded-md border bg-background p-2" value={params.get("active") ?? ""} onChange={(event) => update("active", event.target.value)}><option value="">All statuses</option><option value="true">Active</option><option value="false">Disabled</option></select></label><label className="grid gap-1 text-sm">Role filter<select className="min-h-11 rounded-md border bg-background p-2" value={params.get("role") ?? ""} onChange={(event) => update("role", event.target.value)}><option value="">All roles</option>{["REQUESTER", "REVIEWER", "ADMINISTRATOR"].map((role) => <option key={role}>{role}</option>)}</select></label><ConfigurationLookup kind="departments" label="Department filter" optional values={params.get("department") ? [params.get("department")!] : []} onChange={(ids) => update("department", ids[0] ?? "")} /></div>
            <RequestCollection items={current?.result?.items ?? []} pagination={current?.result?.pagination ?? null} loading={!current} error={current?.error ?? ""} onRetry={() => setRefresh((value) => value + 1)} columns={["User", "Roles", "Department", "Status"]} emptyMessage="No users match this search." onPageChange={(page) => update("page", String(page))} sort={{ orderBy: params.get("sort") ?? "displayName asc", fields: { User: "displayName" }, onChange: (value) => update("sort", value) }} paginationOptions={<label className="flex items-center gap-2 text-sm">Rows per page<select className="min-h-11 rounded-md border bg-background p-2" value={params.get("size") ?? "20"} onChange={(event) => update("size", event.target.value)}>{[10, 20, 50, 100].map((size) => <option key={size}>{size}</option>)}</select></label>} renderDesktopRow={(item) => <><td className="p-3"><Link className="underline" to={`/admin/users/${item.id}`}>{item.displayName}</Link><p className="text-sm">{item.email}</p></td><td className="p-3">{item.roles.join(", ")}</td><td className="p-3">{item.department?.name ?? "Unassigned"}</td><td className="p-3">{item.isActive ? "Active" : "Disabled"}</td></>} renderMobileCard={(item) => <div className="space-y-2"><Link className="font-medium underline" to={`/admin/users/${item.id}`}>{item.displayName}</Link><p>{item.email}</p><p>{item.roles.join(", ")} · {item.isActive ? "Active" : "Disabled"}</p><p>{item.department?.name ?? "No trusted department"}</p></div>} />
        </>}{admin && create && <CreateUserDialog key={generation} onClose={() => setCreate(false)} onCreated={(id) => void navigate(`/admin/users/${id}`)} />}
    </div>;
}
