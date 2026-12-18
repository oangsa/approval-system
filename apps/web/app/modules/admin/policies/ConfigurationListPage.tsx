import { useScopedState } from "~/lib/useScopedState";
import { FeedbackNotice } from "~/components/feedback/FeedbackNotice";
import { useEffect, useState } from "react";
import { Link } from "react-router";
import { type ApprovalPolicyDTO, type AssignmentRuleDTO, type BudgetPolicyDTO, type IPageResult } from "@workflow/contracts";
import { ActionButton, actionStyles } from "~/components/actions/ActionButton";
import { CollectionFilterButton, CollectionFilterChips, CollectionFilterEditor } from "~/components/collections/CollectionFilterControls";
import { CollectionSearchField } from "~/components/collections/CollectionSearchField";
import { CollectionDialog } from "~/components/collections/CollectionDialog";
import { RequestCollection } from "~/components/collections/RequestCollection";
import { fieldClassName } from "~/components/forms/FieldRenderer";
import { ManagedForm } from "~/components/forms/ManagedForm";
import { PageHeader } from "~/components/layout/PageHeader";
import { Input } from "~/components/ui/input";
import { useI18n } from "~/lib/i18n";
import { configurationError } from "./configurationError";
import { formatCurrency } from "~/lib/i18n/formatters";
import { useSession } from "~/modules/auth/sessionContext";
import { saveAssignment, saveBudget, searchConfiguration } from "~/services/configurationService";
import { ConfigurationReference } from "./ConfigurationReference";
import { ConfigurationLookup } from "./ConfigurationLookup";
export type AdminConfigurationKind = "approval-policies" | "reviewer-assignments" | "budget-policies";
type Row = ApprovalPolicyDTO | AssignmentRuleDTO | BudgetPolicyDTO;
interface IConfigurationListPageProps { kind: AdminConfigurationKind; }
interface IConfigurationFilters
{
    active: string;
    departmentId: string | null;
    typeId: string | null;
}
const emptyFilters: IConfigurationFilters = { active: "all", departmentId: null, typeId: null };

export function ConfigurationListPage({ kind }: IConfigurationListPageProps)
{
    const { user, generation } = useSession();
    const { t, locale } = useI18n();
    const titles = { "approval-policies": t("admin.approvalPolicies"), "reviewer-assignments": t("admin.reviewerAssignments"), "budget-policies": t("admin.budgetPolicies") };
    const admin = !!user?.roles.includes("ADMINISTRATOR");
    const [input, setInput] = useState("");
    const [term, setTerm] = useState("");
    const [filters, setFilters] = useState(emptyFilters);
    const [filtersOpen, setFiltersOpen] = useState(false);
    const { active, departmentId, typeId } = filters;
    const [orderBy, setOrderBy] = useState(kind === "approval-policies" ? "code asc" : kind === "reviewer-assignments" ? "key asc" : "maxAmount asc");
    const [page, setPage] = useState(1);
    const [retry, setRetry] = useState(0);
    const loadScope = JSON.stringify([admin, generation, kind, term, active, departmentId, typeId, orderBy, page, retry]);
    const [loading, setLoading] = useScopedState(loadScope, true);
    const [error, setError] = useScopedState<{ cause: unknown } | null>(loadScope, null);
    const [result, setResult] = useState<IPageResult<Row> | null>(null);
    const [editor, setEditor] = useState<AssignmentRuleDTO | BudgetPolicyDTO | "new" | null>(null);
    const [notice, setNotice] = useState(false);
    useEffect(() =>
    {
        const trimmed = input.trim();
        if (trimmed === term) return;
        const timer = setTimeout(() =>
        {
            setTerm(trimmed);
            setPage(1);
        }, 300);
        return () => clearTimeout(timer);
    }, [input, term]);
    useEffect(() =>
    {
        if (!admin) return;
        const controller = new AbortController();
        const name = kind === "approval-policies" ? "code" : "key";
        void searchConfiguration(kind, {
            pageNumber: page, pageSize: 20, orderBy, search: [
                ...(active === "all" ? [] : [{ name: kind === "approval-policies" ? "isEnabled" : "isActive", condition: "EQUAL", value: active === "active" }]),
                ...(departmentId ? [{ name: "departmentId", condition: "EQUAL", value: departmentId }] : []),
                ...(typeId ? [{ name: "typeId", condition: "EQUAL", value: typeId }] : []),
            ], ...(term && kind !== "budget-policies" ? { searchTerm: { name, value: term } } : {})
        }, controller.signal, generation).then((next) =>
        {
            if (!controller.signal.aborted) setResult({ ...next, items: next.items.filter((item): item is Row => "stages" in item || "reviewerUserIds" in item || "maxAmount" in item) });
        }).catch((failure: unknown) =>
        {
            if (!controller.signal.aborted) setError({ cause: failure });
        }).finally(() =>
        {
            if (!controller.signal.aborted) setLoading(false);
        });
        return () => controller.abort();
    }, [admin, generation, kind, term, active, departmentId, typeId, orderBy, page, retry, setError, setLoading]);
    if (!admin) return <p role="alert">{t("admin.adminAccessRequired")}</p>;
    function identity(item: Row)
    {
        if ("code" in item) return <Link className="font-medium underline" to={`/admin/approval-policies/${item.id}`}>{item.code}</Link>;
        return <span className="font-medium">{"key" in item ? item.key : t("admin.ceilingValue", { amount: formatCurrency(item.maxAmount, "THB", locale) })}</span>;
    }
    function details(item: Row)
    {
        return "stages" in item ? t("admin.policyDetails", { priority: item.priority, count: item.stages.length, state: item.isPublished ? t("admin.publishedV", { version: item.versionNumber ?? "—" }) : t("admin.draft") }) : "reviewerUserIds" in item ? t("admin.reviewerDetails", { count: item.reviewerUserIds.length, scope: item.departmentId ? t("admin.departmentSpecific") : t("admin.allDepartments") }) : t("admin.hardCeiling", { scope: item.departmentId ? t("admin.departmentSpecific") : t("admin.typeWide") });
    }
    function scope(item: Row)
    {
        return <p className="mt-1 text-xs text-muted-foreground">{"typeId" in item && <><ConfigurationReference kind="types" id={item.typeId} /> · </>}{item.departmentId ? <ConfigurationReference kind="departments" id={item.departmentId} /> : t("admin.allDepartments")}</p>;
    }
    function edit(item: Row)
    {
        return "stages" in item ? <Link className={actionStyles({ size: "small" })} to={`/admin/approval-policies/${item.id}`}>{t("admin.openPolicy")}</Link> : <ActionButton type="button" size="small" onClick={() => setEditor(item)}>{t("admin.editItem", { item: "key" in item ? item.key : t("admin.ceiling") })}</ActionButton>;
    }
    function applyFilters(next: IConfigurationFilters)
    {
        setFilters(next);
        setPage(1);
    }
    function clearAll()
    {
        setInput("");
        setTerm("");
        applyFilters(emptyFilters);
    }
    const chips = [
        ...(active === "all" ? [] : [{ key: "active", label: t(active === "active" ? "admin.active" : "admin.inactive") } as const]),
        ...(departmentId ? [{ key: "departmentId", label: <>{t("admin.department")}: <ConfigurationReference kind="departments" id={departmentId} /></> } as const] : []),
        ...(typeId ? [{ key: "typeId", label: <>{t("admin.requestType")}: <ConfigurationReference kind="types" id={typeId} /></> } as const] : []),
    ];
    return <div className="min-w-0 space-y-6 wrap-anywhere">
        <PageHeader title={titles[kind]} description={kind === "budget-policies" ? t("admin.budgetDescription") : t("admin.configDescription")} actions={kind === "approval-policies" ? <Link className={actionStyles({ variant: "primary" })} to="/admin/approval-policies/new">{t("admin.newPolicy")}</Link> : <ActionButton type="button" variant="primary" onClick={() => setEditor("new")}>{kind === "reviewer-assignments" ? t("admin.newAssignment") : t("admin.newCeiling")}</ActionButton>} />
        {notice && <FeedbackNotice tone="success">{t("admin.configurationSaved")}</FeedbackNotice>}
        <section aria-label={t("admin.searchFilters")} className="space-y-3 rounded-lg border bg-card p-4">
            <div className="flex flex-wrap items-end gap-3">
                {kind !== "budget-policies" && <CollectionSearchField label={t(kind === "approval-policies" ? "admin.searchCode" : "admin.searchKey")} maxLength={100} value={input} onChange={(event) => setInput(event.target.value)} />}
                <CollectionFilterButton count={chips.length} open={filtersOpen} onOpen={() => setFiltersOpen(true)} />
            </div>
            <CollectionFilterChips onClear={clearAll} chips={[
                ...(term ? [{ key: "search", label: `${t("requests.search")}: ${term}`, onRemove: () =>
                {
                    setInput("");
                    setTerm("");
                    setPage(1);
                } }] : []),
                ...chips.map((chip) => ({ ...chip, onRemove: () => applyFilters({ ...filters, [chip.key]: emptyFilters[chip.key] }) })),
            ]} />
        </section>
        {filtersOpen && <CollectionFilterEditor value={filters} empty={emptyFilters} onClose={() => setFiltersOpen(false)} onApply={(next) =>
        {
            applyFilters(next);
            setFiltersOpen(false);
        }}>{(draft, setDraft) => <>
            <label className="grid content-start gap-2 text-sm">{t("admin.status")}
                <select className={fieldClassName} value={draft.active} onChange={(event) => setDraft({ ...draft, active: event.target.value })}>
                    <option value="all">{t("admin.allStatuses")}</option>
                    <option value="active">{t("admin.active")}</option>
                    <option value="inactive">{t("admin.inactive")}</option>
                </select>
            </label>
            <ConfigurationLookup kind="departments" label={t("admin.departmentFilter")} optional values={draft.departmentId ? [draft.departmentId] : []} onChange={(ids) => setDraft({ ...draft, departmentId: ids[0] ?? null })} />
            {kind !== "reviewer-assignments" && <ConfigurationLookup kind="types" label={t("admin.requestTypeFilter")} optional emptyLabel={t("admin.allTypes")} values={draft.typeId ? [draft.typeId] : []} onChange={(ids) => setDraft({ ...draft, typeId: ids[0] ?? null })} />}
        </>}</CollectionFilterEditor>}
        {kind === "approval-policies" && <p className="text-sm text-muted-foreground">{t("admin.priorityHint")}</p>}
        <RequestCollection items={result?.items ?? []} pagination={result?.pagination ?? null} loading={loading} error={error ? configurationError(error.cause, t("admin.policyFailed"), locale) : ""} onRetry={() => setRetry((value) => value + 1)} columns={[t("admin.configuration"), t("admin.routing"), t("admin.state"), t("admin.actions")]} emptyMessage={t("admin.noConfiguration")} onPageChange={setPage}
            sort={{
                orderBy, fields: { [t("admin.configuration")]: kind === "approval-policies" ? "code" : kind === "reviewer-assignments" ? "key" : "maxAmount", ...(kind === "approval-policies" ? { [t("admin.routing")]: "priority" } : {}) }, onChange: (next) =>
                {
                    setOrderBy(next); setPage(1);
                }
            }}
            renderDesktopRow={(item) => <><td className="p-3">{identity(item)}{scope(item)}</td><td className="p-3 text-sm text-muted-foreground">{details(item)}</td><td className="p-3">{("isEnabled" in item ? item.isEnabled : item.isActive) ? t("admin.active") : t("admin.inactive")} · {t("admin.versionValue", { version: item.version })}</td><td className="p-3">{edit(item)}</td></>}
            renderMobileCard={(item) => <div className="space-y-3">{identity(item)}{scope(item)}<p className="text-sm">{details(item)}</p>{edit(item)}</div>} />
        {editor && kind !== "approval-policies" && <CollectionDialog title={kind === "reviewer-assignments" ? t("admin.assignment") : t("admin.ceiling")} description={t("admin.configDialogDescription")} onClose={() => setEditor(null)}><ConfigurationRecordForm kind={kind} initial={editor} onSaved={() =>
        {
            setEditor(null); setRetry((value) => value + 1); setNotice(true);
        }} /></CollectionDialog>}
    </div>;
}
interface IConfigurationRecordFormProps { kind: "reviewer-assignments" | "budget-policies"; initial: AssignmentRuleDTO | BudgetPolicyDTO | "new"; onSaved(): void; }
function ConfigurationRecordForm({ kind, initial, onSaved }: IConfigurationRecordFormProps)
{
    const { generation } = useSession();
    const { t, locale } = useI18n();
    const existing = initial === "new" ? null : initial;
    const [key, setKey] = useState(existing && "key" in existing ? existing.key : "");
    const [departmentId, setDepartmentId] = useState(existing?.departmentId ?? null);
    const [typeId, setTypeId] = useState(existing && "typeId" in existing ? existing.typeId : "");
    const [reviewerUserIds, setReviewerUserIds] = useState(existing && "reviewerUserIds" in existing ? existing.reviewerUserIds : []);
    const [maxAmount, setMaxAmount] = useState(existing && "maxAmount" in existing ? existing.maxAmount : "");
    const [isActive, setIsActive] = useState(existing?.isActive ?? true);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState<{ cause: unknown } | null>(null);
    async function save()
    {
        setBusy(true);
        try
        {
            if (kind === "reviewer-assignments")
            {
                if (existing) await saveAssignment(existing.id, { expectedVersion: existing.version, departmentId, reviewerUserIds, isActive }, generation);
                else await saveAssignment(null, { key, departmentId, reviewerUserIds, isActive }, generation);
            }
            else await saveBudget(existing?.id ?? null, { typeId, departmentId, maxAmount, isActive, ...(existing ? { expectedVersion: existing.version } : {}) }, generation);
            onSaved();
        }
        catch (failure)
        {
            setError({ cause: failure });
        }
        finally
        {
            setBusy(false);
        }
    }
    return <div className="p-6"><ManagedForm busy={busy} onSubmit={(event) =>
    {
        event.preventDefault(); void save();
    }}>
        {kind === "reviewer-assignments" ? <>
            <label className="grid gap-2 text-sm">{t("admin.assignmentKey")}<Input value={key} readOnly={!!existing} className={existing ? "bg-muted text-muted-foreground" : undefined} onChange={(event) =>
            {
                if (!existing) setKey(event.target.value);
            }} /></label>
            <ConfigurationLookup kind="reviewers" label={t("admin.eligibleReviewers")} values={reviewerUserIds} multiple onChange={setReviewerUserIds} />
            <p className="text-sm text-muted-foreground">{t("admin.reviewerHint")}</p>
        </> : <>
            <ConfigurationLookup kind="types" label={t("admin.requestType")} values={typeId ? [typeId] : []} onChange={(ids) => setTypeId(ids[0] ?? "")} />
            <label className="grid gap-2 text-sm">{t("admin.maxAmount")}<Input inputMode="decimal" value={maxAmount} onChange={(event) => setMaxAmount(event.target.value)} /></label>
            <p className="text-sm text-muted-foreground">{t("admin.ceilingHint")}</p>
        </>}
        <ConfigurationLookup kind="departments" label={t("admin.department")} values={departmentId ? [departmentId] : []} optional onChange={(ids) => setDepartmentId(ids[0] ?? null)} />
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={isActive} onChange={(event) => setIsActive(event.target.checked)} />{t("admin.active")}</label>
        {error && <p role="alert" className="whitespace-pre-wrap text-sm text-destructive">{configurationError(error.cause, t("admin.policyFailed"), locale)}</p>}
        <ActionButton type="submit" variant="primary">{busy ? t("admin.saving") : t("admin.saveConfiguration")}</ActionButton>
    </ManagedForm></div>;
}
