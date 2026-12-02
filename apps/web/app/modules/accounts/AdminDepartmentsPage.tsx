import { useEffect, useRef, useState } from "react";
import type { DepartmentSummary } from "@workflow/contracts";
import { createDepartmentSchema, patchDepartmentSchema } from "@workflow/contracts";
import { ActionButton } from "~/components/actions/ActionButton";
import { CollectionDialog } from "~/components/collections/CollectionDialog";
import { RequestCollection } from "~/components/collections/RequestCollection";
import { Input } from "~/components/ui/input";
import { PageHeader } from "~/components/layout/PageHeader";
import { useSession } from "~/modules/auth/sessionContext";
import { accountFailure } from "~/services/accountService";
import { createManagedDepartment, readManagedDepartment, updateManagedDepartment } from "~/services/adminAccountService";
import { searchConfiguration } from "~/services/configurationService";

interface IDepartmentDialogProps { initial: { data: DepartmentSummary; version: number } | null; onClose(): void; onSaved(): void; }
function DepartmentDialog({ initial, onClose, onSaved }: IDepartmentDialogProps)
{
    const { generation } = useSession();
    const active = useRef(true);
    useEffect(() =>
    {
        active.current = true;
        return () =>
        {
            active.current = false;
        };
    }, []);
    const [code, setCode] = useState(initial?.data.code ?? ""), [name, setName] = useState(initial?.data.name ?? "");
    const [enabled, setEnabled] = useState(initial?.data.isActive ?? true), [pending, setPending] = useState(false), [error, setError] = useState("");
    async function submit(event: React.FormEvent<HTMLFormElement>)
    {
        event.preventDefault(); if (pending) return;
        const body = initial ? { name, isActive: enabled, expectedVersion: initial.version } : { code, name };
        const parsed = (initial ? patchDepartmentSchema : createDepartmentSchema).safeParse(body);
        if (!parsed.success)
        {
            setError(parsed.error.issues[0]?.message ?? "Check the fields."); return;
        }
        setPending(true); setError("");
        try
        {
            if (initial) await updateManagedDepartment(initial.data.id, body, generation);
            else await createManagedDepartment(body, generation);
            if (active.current) onSaved();
        }
        catch (failure)
        {
            if (active.current) setError(accountFailure(failure));
        }
        finally
        {
            if (active.current) setPending(false);
        }
    }
    return <CollectionDialog title={initial ? "Edit department" : "Create department"} description="Department codes are stable. Changes affect current trusted membership and future submissions, while historical request snapshots remain intact." onClose={() =>
    {
        if (!pending) onClose();
    }}><form className="space-y-4 p-5" onSubmit={(event) => void submit(event)}><fieldset disabled={pending} className="space-y-4">
        <label className="grid gap-1 text-sm">Department code<Input required readOnly={!!initial} maxLength={100} value={code} onChange={(event) => setCode(event.target.value)} /></label>
        <label className="grid gap-1 text-sm">Department name<Input required maxLength={200} value={name} onChange={(event) => setName(event.target.value)} /></label>
        {initial && <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={enabled} onChange={(event) => setEnabled(event.target.checked)} />Active department</label>}
    </fieldset>{error && <p role="alert" className="text-sm text-destructive">{error}</p>}<div className="flex justify-end gap-3"><ActionButton type="button" disabled={pending} onClick={onClose}>Cancel</ActionButton><ActionButton type="submit" disabled={pending} variant="primary">{pending ? "Saving…" : "Save department"}</ActionButton></div></form></CollectionDialog>;
}
export function AdminDepartmentsPage()
{
    const { generation } = useSession();
    return <DepartmentsContent key={generation} />;
}
function DepartmentsContent()
{
    const { generation, user } = useSession();
    const admin = !!user?.roles.includes("ADMINISTRATOR");
    const active = useRef(true);
    useEffect(() =>
    {
        active.current = true;
        return () =>
        {
            active.current = false;
        };
    }, []);
    const [draft, setDraft] = useState(""), [term, setTerm] = useState(""), [page, setPage] = useState(1), [size, setSize] = useState(20);
    const [enabled, setEnabled] = useState(""), [sort, setSort] = useState("name asc"), [refresh, setRefresh] = useState(0);
    const key = JSON.stringify([generation, term, page, size, enabled, sort, refresh]);
    const [state, setState] = useState<{ key: string; result?: Awaited<ReturnType<typeof searchConfiguration>>; error?: string } | null>(null);
    const [editor, setEditor] = useState<"new" | Awaited<ReturnType<typeof readManagedDepartment>> | null>(null);
    const [readError, setReadError] = useState("");
    useEffect(() =>
    {
        if (!admin) return;
        const controller = new AbortController();
        void Promise.resolve().then(() => searchConfiguration("departments", { pageNumber: page, pageSize: size, search: enabled ? [{ name: "isActive", condition: "EQUAL", value: enabled === "true" }] : [], ...(term ? { searchTerm: { name: "name", value: term } } : {}), orderBy: sort }, controller.signal, generation)).then((result) =>
        {
            if (!controller.signal.aborted) setState({ key, result });
        }).catch((failure) =>
        {
            if (!controller.signal.aborted) setState({ key, error: accountFailure(failure) });
        });
        return () => controller.abort();
    }, [admin, generation, key, page, size, enabled, term, sort]);
    async function edit(id: string)
    {
        setReadError("");
        try
        {
            const result = await readManagedDepartment(id, generation);
            if (active.current) setEditor(result);
        }
        catch (failure)
        {
            if (active.current) setReadError(accountFailure(failure));
        }
    }
    const current = state?.key === key ? state : null;
    const items = (current?.result?.items ?? []).filter((item): item is DepartmentSummary => "code" in item && "name" in item && !("typeId" in item));
    return <div className="space-y-6"><PageHeader title="Department management" description="Trusted department definitions and active status." actions={admin && <ActionButton variant="primary" onClick={() => setEditor("new")}>New department</ActionButton>} />
        {!admin ? <p role="alert">Administrator access required.</p> : <><form className="flex flex-wrap items-end gap-3" onSubmit={(event) =>
        {
            event.preventDefault(); setTerm(draft.trim()); setPage(1);
        }}><label className="grid gap-1 text-sm">Search departments<Input value={draft} onChange={(event) => setDraft(event.target.value)} /></label><ActionButton type="submit">Search</ActionButton><label className="grid gap-1 text-sm">Department status<select className="min-h-11 rounded-md border bg-background p-2" value={enabled} onChange={(event) =>
        {
            setEnabled(event.target.value); setPage(1);
        }}><option value="">All statuses</option><option value="true">Active</option><option value="false">Inactive</option></select></label><ActionButton type="button" onClick={() => setRefresh((value) => value + 1)}>Refresh</ActionButton></form>
            {readError && <p role="alert">{readError}</p>}<RequestCollection items={items} pagination={current?.result?.pagination ?? null} loading={!current} error={current?.error ?? ""} onRetry={() => setRefresh((value) => value + 1)} columns={["Department", "Code", "Status", "Actions"]} emptyMessage="No departments match this search." onPageChange={setPage} sort={{ orderBy: sort, fields: { Department: "name", Code: "code" }, onChange: (value) =>
            {
                setSort(value); setPage(1);
            }}} paginationOptions={<label className="flex items-center gap-2 text-sm">Rows per page<select className="min-h-11 rounded-md border bg-background p-2" value={size} onChange={(event) =>
            {
                setSize(Number(event.target.value)); setPage(1);
            }}>{[10, 20, 50, 100].map((value) => <option key={value}>{value}</option>)}</select></label>} renderDesktopRow={(item) => <><td className="p-3">{item.name}</td><td className="p-3">{item.code}</td><td className="p-3">{item.isActive ? "Active" : "Inactive"}</td><td className="p-3"><ActionButton onClick={() => void edit(item.id)}>Edit {item.code}</ActionButton></td></>} renderMobileCard={(item) => <div className="space-y-2"><p className="font-medium">{item.name}</p><p>{item.code} · {item.isActive ? "Active" : "Inactive"}</p><ActionButton onClick={() => void edit(item.id)}>Edit {item.code}</ActionButton></div>} />
        </>}{admin && editor && <DepartmentDialog initial={editor === "new" ? null : editor} onClose={() => setEditor(null)} onSaved={() =>
        {
            setEditor(null); setRefresh((value) => value + 1);
        }} />}
    </div>;
}
