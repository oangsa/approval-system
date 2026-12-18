import { useScopedState } from "~/lib/useScopedState";
import { FeedbackNotice } from "~/components/feedback/FeedbackNotice";
import { useEffect, useRef, useState } from "react";
import { Link, useNavigate, useParams } from "react-router";
import { compareDecimals, moneySchema, policyContentSchema, type ApprovalPolicyDTO, type PolicyContent } from "@workflow/contracts";
import { ActionButton } from "~/components/actions/ActionButton";
import { CollectionDialog } from "~/components/collections/CollectionDialog";
import { ManagedForm } from "~/components/forms/ManagedForm";
import { PageHeader } from "~/components/layout/PageHeader";
import { Input } from "~/components/ui/input";
import { useI18n } from "~/lib/i18n";
import { configurationError } from "./configurationError";
import { useSession } from "~/modules/auth/sessionContext";
import { createPolicy, policyAction, searchConfiguration } from "~/services/configurationService";
import { RequestTypeActionAttempt } from "~/services/requestTypeService";
import { ConfigurationLookup } from "./ConfigurationLookup";
const initial: PolicyContent = { typeId: "", departmentId: null, priority: 10, minAmount: null, maxAmount: null, stages: [{ stageNumber: 1, reviewerAssignmentKeys: [], slaBusinessMinutes: 480 }] };
function contentOf(policy: ApprovalPolicyDTO): PolicyContent
{
    const { typeId, departmentId, priority, minAmount, maxAmount, stages } = policy;
    return { typeId, departmentId, priority, minAmount, maxAmount, stages };
}
export function ApprovalPolicyEditorPage()
{
    const { id = "new" } = useParams();
    const navigate = useNavigate();
    const { user, generation } = useSession();
    const { t, locale } = useI18n();
    const admin = !!user?.roles.includes("ADMINISTRATOR");
    const [record, setRecord] = useState<ApprovalPolicyDTO | null>(null);
    const [content, setContent] = useState<PolicyContent>(initial);
    const [code, setCode] = useState("");
    const [busy, setBusy] = useState(false);
    const [notice, setNotice] = useState("");
    const [retry, setRetry] = useState(0);
    const loadScope = JSON.stringify([admin, id, generation, retry]);
    const [loading, setLoading] = useScopedState(loadScope, id !== "new");
    const [errorState, setErrorState] = useScopedState<{ failure: unknown } | { unavailable: true } | null>(loadScope, null);
    const error = errorState ? "unavailable" in errorState ? t("admin.policyUnavailable") : configurationError(errorState.failure, t("admin.policyFailed"), locale) : "";
    const [confirmation, setConfirmation] = useState<"publish" | "disable" | null>(null);
    const [sample, setSample] = useState("");
    const attempts = useRef(new RequestTypeActionAttempt());
    const dirty = !!record && JSON.stringify(content) !== JSON.stringify(contentOf(record));
    const editable = id === "new" || !!record && !record.isPublished;
    useEffect(() =>
    {
        if (!admin || id === "new") return;
        const controller = new AbortController();
        void searchConfiguration("approval-policies", { search: [{ name: "id", condition: "EQUAL", value: id }], pageSize: 1 }, controller.signal, generation).then((result) =>
        {
            if (controller.signal.aborted) return;
            const item = result.items[0];
            if (!item || !("stages" in item))
            {
                setErrorState({ unavailable: true }); return;
            }
            setRecord(item); setContent(contentOf(item)); setCode(item.code); attempts.current.Clear();
        }).catch((failure: unknown) =>
        {
            if (!controller.signal.aborted) setErrorState({ failure });
        }).finally(() =>
        {
            if (!controller.signal.aborted) setLoading(false);
        });
        return () => controller.abort();
    }, [admin, id, generation, retry, setErrorState, setLoading]);
    async function action(operation: "save" | "branch" | "publish" | "disable")
    {
        setBusy(true);
        try
        {
            const result = operation === "save" && !record ? await createPolicy({ ...content, code }, generation) : await policyAction(record!.id, operation === "save" ? "patch" : operation, { expectedVersion: record!.version, ...(operation === "save" ? policyContentSchema.parse(content) : {}) }, attempts.current, generation);
            setRecord(result); setContent(contentOf(result)); setCode(result.code); attempts.current.Clear();
            setNotice(operation === "publish" ? t("admin.policyPublished", { version: result.versionNumber ?? "—" }) : operation === "branch" ? t("admin.draftBranched") : operation === "disable" ? t("admin.policyDisabled") : t("admin.draftSaved"));
            setConfirmation(null);
            if (id === "new") void navigate(`/admin/approval-policies/${result.id}`, { replace: true });
        }
        catch (failure)
        {
            setErrorState({ failure }); setConfirmation(null);
        }
        finally
        {
            setBusy(false);
        }
    }
    if (!admin) return <p role="alert">{t("admin.adminAccessRequired")}</p>;
    if (loading) return <p role="status">{t("admin.loadingPolicy")}</p>;
    function updateStage(index: number, changes: Partial<PolicyContent["stages"][number]>)
    {
        setContent((current) => ({ ...current, stages: current.stages.map((stage, position) => position === index ? { ...stage, ...changes } : stage) }));
    }
    const validSample = moneySchema.safeParse(sample).success;
    const validBounds = [content.minAmount, content.maxAmount].every((value) => value === null || moneySchema.safeParse(value).success);
    const match = validBounds && validSample && (content.minAmount === null || compareDecimals(sample, content.minAmount) >= 0) && (content.maxAmount === null || compareDecimals(sample, content.maxAmount) <= 0);
    return <div className="min-w-0 space-y-6 wrap-anywhere">
        <PageHeader title={record ? t("admin.policyTitle", { code: record.code }) : t("admin.newApprovalPolicy")} description={t("admin.policyDescription")} actions={<Link className="text-sm underline" to="/admin/approval-policies">{t("admin.backPolicies")}</Link>} />
        {notice && <FeedbackNotice tone="success">{notice}</FeedbackNotice>}
        {error && <FeedbackNotice tone="error"><p className="text-destructive">{error}</p>{id !== "new" && <ActionButton type="button" onClick={() => setRetry((value) => value + 1)}>{t("admin.reloadServer")}</ActionButton>}</FeedbackNotice>}
        {(record || id === "new") && <>
            <section className="flex flex-wrap items-center gap-3 rounded-xl border bg-card p-4 text-sm">
                <p>{record ? `${record.isPublished ? t("admin.publishedV", { version: record.versionNumber ?? "—" }) : t("admin.editableDraft")} · ${t("admin.versionValue", { version: record.version })} · ${record.isEnabled ? t("admin.enabled") : t("admin.disabled")}` : t("admin.unpublishedDraft")}</p>
                {record?.isPublished && <ActionButton type="button" disabled={busy} onClick={() => void action("branch")}>{t("admin.branchDraft")}</ActionButton>}
                {record && !record.isPublished && <ActionButton type="button" disabled={busy || dirty} onClick={() => setConfirmation("publish")}>{t("admin.publishVersion")}</ActionButton>}
                {record?.isEnabled && <ActionButton type="button" disabled={busy || dirty} onClick={() => setConfirmation("disable")}>{t("admin.disablePolicy")}</ActionButton>}
                {dirty && <p className="text-muted-foreground">{t("admin.saveBeforePolicy")}</p>}
            </section>
            <ManagedForm busy={busy} onSubmit={(event) =>
            {
                event.preventDefault(); if (editable) void action("save");
            }}>
                <fieldset disabled={!editable} className="min-w-0 space-y-6">
                    <section className="grid gap-6 rounded-xl border bg-card p-5 sm:grid-cols-2">
                        <label className="grid gap-2 text-sm">{t("admin.policyCode")}<Input value={code} disabled={!!record} onChange={(event) => setCode(event.target.value)} /></label>
                        <label className="grid gap-2 text-sm">{t("admin.numericPriority")}<Input type="number" value={content.priority} onChange={(event) => setContent({ ...content, priority: Number(event.target.value) })} /></label>
                        <ConfigurationLookup kind="types" label={t("admin.requestType")} values={content.typeId ? [content.typeId] : []} onChange={(ids) => setContent({ ...content, typeId: ids[0] ?? "" })} />
                        <ConfigurationLookup kind="departments" label={t("admin.department")} values={content.departmentId ? [content.departmentId] : []} optional onChange={(ids) => setContent({ ...content, departmentId: ids[0] ?? null })} />
                        <label className="grid gap-2 text-sm">{t("admin.minimumAmount")}<Input inputMode="decimal" value={content.minAmount ?? ""} onChange={(event) => setContent({ ...content, minAmount: event.target.value || null })} /></label>
                        <label className="grid gap-2 text-sm">{t("admin.maximumAmountOptional")}<Input inputMode="decimal" value={content.maxAmount ?? ""} onChange={(event) => setContent({ ...content, maxAmount: event.target.value || null })} /></label>
                    </section>
                    {content.stages.map((stage, index) => <section key={stage.stageNumber} aria-label={t("admin.stage", { number: stage.stageNumber })} className="space-y-4 rounded-xl border bg-card p-5">
                        <h2 className="font-semibold">{t("admin.stageAll", { number: stage.stageNumber })}</h2>
                        <ConfigurationLookup kind="assignments" label={t("admin.stageKeys", { number: stage.stageNumber })} values={stage.reviewerAssignmentKeys} multiple onChange={(ids) => updateStage(index, { reviewerAssignmentKeys: ids })} />
                        <label className="grid max-w-xs gap-2 text-sm">{t("admin.stageMinutes", { number: stage.stageNumber })}<Input type="number" min="1" value={stage.slaBusinessMinutes} onChange={(event) => updateStage(index, { slaBusinessMinutes: Number(event.target.value) })} /></label>
                        <p className="text-sm text-muted-foreground">{t("admin.stageTiming")} {index === 0 ? t("admin.startsSubmission") : t("admin.startsActionable")}</p>
                        {index === 1 && <ActionButton type="button" onClick={() => setContent({ ...content, stages: content.stages.slice(0, 1) })}>{t("admin.removeStage")}</ActionButton>}
                    </section>)}
                    {content.stages.length === 1 && <ActionButton type="button" onClick={() => setContent({ ...content, stages: [...content.stages, { stageNumber: 2, reviewerAssignmentKeys: [], slaBusinessMinutes: 480 }] })}>{t("admin.addStage")}</ActionButton>}
                    {editable && <ActionButton type="submit" variant="primary">{busy ? t("admin.saving") : t("admin.saveDraft")}</ActionButton>}
                </fieldset>
            </ManagedForm>
            <aside aria-label={t("admin.routingExplanation")} className="space-y-3 rounded-xl border bg-muted/30 p-5">
                <h2 className="font-semibold">{t("admin.routingExplanation")}</h2>
                <p className="text-sm">{t("admin.routingMatch", { department: content.departmentId ? t("admin.selectedDepartment") : t("admin.anyDepartment"), priority: content.priority })}</p>
                <label className="grid max-w-xs gap-2 text-sm">{t("admin.sampleAmount")}<Input inputMode="decimal" value={sample} onChange={(event) => setSample(event.target.value)} /></label>
                <p className="text-sm">{sample ? validSample && validBounds ? match ? t("admin.amountMatches", { count: content.stages.length }) : t("admin.outsideBounds") : t("admin.enterDecimal") : t("admin.enterSample")}</p>
                <p className="text-sm text-muted-foreground">{t("admin.routingHint")}</p>
            </aside>
        </>}
        {confirmation && <CollectionDialog title={confirmation === "publish" ? t("admin.publishPolicyQuestion") : t("admin.disablePolicyQuestion")} description={t("admin.policyDialogDescription")} onClose={() =>
        {
            if (!busy) setConfirmation(null);
        }}><div className="flex justify-end gap-3 p-6"><ActionButton type="button" disabled={busy} onClick={() => setConfirmation(null)}>{t("admin.cancel")}</ActionButton><ActionButton type="button" variant="primary" disabled={busy} onClick={() => void action(confirmation)}>{t(confirmation === "publish" ? "admin.confirmPublish" : "admin.confirmDisable")}</ActionButton></div></CollectionDialog>}
    </div>;
}
