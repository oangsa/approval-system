import { FeedbackNotice } from "~/components/feedback/FeedbackNotice";
import { CollectionSearchField } from "~/components/collections/CollectionSearchField";
import { useEffect, useRef, useState } from "react";
import type { DepartmentSummary } from "@workflow/contracts";
import { createDepartmentSchema, patchDepartmentSchema } from "@workflow/contracts";
import { ActionButton } from "~/components/actions/ActionButton";
import { CollectionDialog } from "~/components/collections/CollectionDialog";
import { RequestCollection } from "~/components/collections/RequestCollection";
import { Input } from "~/components/ui/input";
import { PageHeader } from "~/components/layout/PageHeader";
import { useSession } from "~/modules/auth/sessionContext";
import { useI18n } from "~/lib/i18n";
import { formatAccountProblem, useAccountDocumentTitle, type AccountProblem } from "./accountPresentation";
import { createManagedDepartment, readManagedDepartment, updateManagedDepartment } from "~/services/adminAccountService";
import { searchConfiguration } from "~/services/configurationService";

interface IDepartmentDialogProps { initial: { data: DepartmentSummary; version: number } | null; onClose(): void; onSaved(): void; }
function DepartmentDialog({ initial, onClose, onSaved }: IDepartmentDialogProps)
{
    const { generation } = useSession();
    const { t, locale } = useI18n();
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
    const [enabled, setEnabled] = useState(initial?.data.isActive ?? true), [pending, setPending] = useState(false), [problem, setProblem] = useState<AccountProblem | null>(null);
    async function submit(event: React.FormEvent<HTMLFormElement>)
    {
        event.preventDefault(); if (pending) return;
        const body = initial ? { name, isActive: enabled, expectedVersion: initial.version } : { code, name };
        const parsed = (initial ? patchDepartmentSchema : createDepartmentSchema).safeParse(body);
        if (!parsed.success)
        {
            setProblem({ failure: parsed.error }); return;
        }
        setPending(true); setProblem(null);
        try
        {
            if (initial) await updateManagedDepartment(initial.data.id, body, generation);
            else await createManagedDepartment(body, generation);
            if (active.current) onSaved();
        }
        catch (failure)
        {
            if (active.current) setProblem({ failure });
        }
        finally
        {
            if (active.current) setPending(false);
        }
    }
    const error = formatAccountProblem(problem, locale);
    return <CollectionDialog title={initial ? t("account.department.edit") : t("account.department.create")} description={t("account.department.description")} onClose={() =>
    {
        if (!pending) onClose();
    }}><form noValidate className="space-y-4 p-5" onSubmit={(event) => void submit(event)}><fieldset disabled={pending} className="space-y-4">
        <label className="grid gap-1 text-sm">{t("account.department.code")}<Input required readOnly={!!initial} maxLength={100} value={code} onChange={(event) => setCode(event.target.value)} /></label>
        <label className="grid gap-1 text-sm">{t("account.department.name")}<Input required maxLength={200} value={name} onChange={(event) => setName(event.target.value)} /></label>
        {initial && <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={enabled} onChange={(event) => setEnabled(event.target.checked)} />{t("account.department.active")}</label>}
    </fieldset>{error && <p role="alert" className="text-sm text-destructive">{error}</p>}<div className="flex justify-end gap-3"><ActionButton type="button" disabled={pending} onClick={onClose}>{t("admin.cancel")}</ActionButton><ActionButton type="submit" disabled={pending} variant="primary">{pending ? t("account.department.saving") : t("account.department.save")}</ActionButton></div></form></CollectionDialog>;
}
export function AdminDepartmentsPage()
{
    const { generation } = useSession();
    return <DepartmentsContent key={generation} />;
}
function DepartmentsContent()
{
    const { generation, user } = useSession();
    const { t, locale } = useI18n();
    useAccountDocumentTitle("account.departments.title");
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
    const [state, setState] = useState<{ key: string; result?: Awaited<ReturnType<typeof searchConfiguration>>; problem?: AccountProblem } | null>(null);
    const [editor, setEditor] = useState<"new" | Awaited<ReturnType<typeof readManagedDepartment>> | null>(null);
    const [confirmation, setConfirmation] = useState<"account.department.created" | "account.department.saved" | null>(null);
    const [readProblem, setReadProblem] = useState<AccountProblem | null>(null);
    useEffect(() =>
    {
        if (!admin) return;
        const controller = new AbortController();
        void Promise.resolve().then(() => searchConfiguration("departments", { pageNumber: page, pageSize: size, search: enabled ? [{ name: "isActive", condition: "EQUAL", value: enabled === "true" }] : [], ...(term ? { searchTerm: { name: "name", value: term } } : {}), orderBy: sort }, controller.signal, generation)).then((result) =>
        {
            if (!controller.signal.aborted) setState({ key, result });
        }).catch((failure) =>
        {
            if (!controller.signal.aborted) setState({ key, problem: { failure } });
        });
        return () => controller.abort();
    }, [admin, generation, key, page, size, enabled, term, sort]);
    async function edit(id: string)
    {
        setReadProblem(null);
        try
        {
            const result = await readManagedDepartment(id, generation);
            if (active.current) setEditor(result);
        }
        catch (failure)
        {
            if (active.current) setReadProblem({ failure });
        }
    }
    const current = state?.key === key ? state : null;
    const readError = formatAccountProblem(readProblem, locale);
    const items = (current?.result?.items ?? []).filter((item): item is DepartmentSummary => "code" in item && "name" in item && !("typeId" in item));
    return <div className="space-y-6"><PageHeader title={t("account.departments.title")} description={t("account.departments.description")} actions={admin && <ActionButton variant="primary" onClick={() => setEditor("new")}>{t("account.departments.new")}</ActionButton>} />
        {!admin ? <p role="alert">{t("account.adminRequired")}</p> : <><form className="flex flex-wrap items-end gap-3" onSubmit={(event) =>
        {
            event.preventDefault(); setTerm(draft.trim()); setPage(1);
        }}><CollectionSearchField label={t("account.departments.search")} value={draft} onChange={(event) => setDraft(event.target.value)} /><ActionButton type="submit">{t("admin.search")}</ActionButton><label className="grid gap-1 text-sm">{t("account.departments.status")}<select className="min-h-11 rounded-md border bg-background p-2" value={enabled} onChange={(event) =>
        {
            setEnabled(event.target.value); setPage(1);
        }}><option value="">{t("admin.allStatuses")}</option><option value="true">{t("admin.active")}</option><option value="false">{t("admin.inactive")}</option></select></label><ActionButton type="button" onClick={() => setRefresh((value) => value + 1)}>{t("account.refresh")}</ActionButton></form>
            {confirmation && <FeedbackNotice tone="success" onDismiss={() => setConfirmation(null)}>{t(confirmation)}</FeedbackNotice>}
            {readError && <FeedbackNotice tone="error">{readError}</FeedbackNotice>}<RequestCollection items={items} pagination={current?.result?.pagination ?? null} loading={!current} error={formatAccountProblem(current?.problem, locale)} loadingMessage={t("account.departments.loading")} onRetry={() => setRefresh((value) => value + 1)} columns={[t("admin.department"), t("admin.code"), t("admin.status"), t("admin.actions")]} emptyMessage={t("account.departments.empty")} onPageChange={setPage} sort={{ orderBy: sort, fields: { [t("admin.department")]: "name", [t("admin.code")]: "code" }, onChange: (value) =>
            {
                setSort(value); setPage(1);
            }}} pageSize={{ value: size, options: [10, 20, 50, 100], onChange: (value) =>
            {
                setSize(Number(value));
                setPage(1);
            } }} renderDesktopRow={(item) => <><td className="p-3">{item.name}</td><td className="p-3">{item.code}</td><td className="p-3">{item.isActive ? t("admin.active") : t("admin.inactive")}</td><td className="p-3"><ActionButton onClick={() => void edit(item.id)}>{t("admin.editItem", { item: item.code })}</ActionButton></td></>} renderMobileCard={(item) => <div className="space-y-2"><p className="font-medium">{item.name}</p><p>{item.code} · {item.isActive ? t("admin.active") : t("admin.inactive")}</p><ActionButton onClick={() => void edit(item.id)}>{t("admin.editItem", { item: item.code })}</ActionButton></div>} />
        </>}{admin && editor && <DepartmentDialog initial={editor === "new" ? null : editor} onClose={() => setEditor(null)} onSaved={() =>
        {
            setConfirmation(editor === "new" ? "account.department.created" : "account.department.saved");
            setEditor(null); setRefresh((value) => value + 1);
        }} />}
    </div>;
}
