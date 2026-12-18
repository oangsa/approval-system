import { FeedbackNotice } from "~/components/feedback/FeedbackNotice";
import { ZodError, type z } from "zod";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { Link, useBeforeUnload, useBlocker, useLocation, useNavigate } from "react-router";
import { CheckCircle2, ChevronLeft, ChevronRight, LoaderCircle } from "lucide-react";
import { applicableFields, createFieldRecord, createRequestSchema, formatMoney, getFieldValue, isPresent, resolveLocalizedText, safeItemTotal, setFieldValue, sumAmounts, validateFields, type AttachmentDTO, type IRequestTypeSearchResult, type CreateRequest, type IFieldIssue, type PublishedRequestType, type RequestDetail } from "@workflow/contracts";
import { requestApi } from "~/api/requests";
import { isApiFailure } from "~/api/errors";
import { ActionButton } from "~/components/actions/ActionButton";
import { trapDialogTab } from "~/components/collections/CollectionDialog";
import { Button } from "~/components/ui/button";
import { Input } from "~/components/ui/input";
import { LineItemsEditor } from "~/components/forms/LineItemsEditor";
import { ManagedForm } from "~/components/forms/ManagedForm";
import { FieldRenderer, fieldClassName } from "~/components/forms/FieldRenderer";
import { PriorityBadge } from "~/components/status/PriorityBadge";
import { useI18n, type Locale, type TranslationKey } from "~/lib/i18n";
import { formatMessageFailure, presentLocalizedFailure, type IMessageFailure } from "~/lib/i18n/errors";
import { formatFieldIssue, formatZodIssue } from "~/lib/i18n/validation";
import { createTranslator } from "~/lib/i18n";
import { useSession } from "~/modules/auth/sessionContext";
import { readAttachments, RequestEditingSession } from "~/services/requestService";
import { formatFileSize, requestPriorityLabel } from "./requestPresentation";
import { RequestResult } from "./RequestResult";
import { WorkingAttachmentsUploader, type IWorkingAttachmentOperationState } from "./WorkingAttachmentsUploader";

const IDLE_ATTACHMENT_OPERATIONS: IWorkingAttachmentOperationState = {
    ensuringDraft: false,
    uploadingCount: 0,
    finalizingCount: 0,
    reconcilingCount: 0,
    unknownCount: 0,
    deleting: false,
    hasUnresolvedOperations: false,
};

function unresolvedAttachmentMessage(state: IWorkingAttachmentOperationState, locale: Locale): string
{
    const t = createTranslator(locale);
    if (state.unknownCount > 0 && state.uploadingCount === 0 && state.finalizingCount === 0 && state.reconcilingCount === 0 && !state.ensuringDraft && !state.deleting)
    {
        return t("requests.wVerifyAttachment");
    }
    return t("requests.wWaitAttachment");
}
function fieldInputId(field: string): string
{
    return field.replace(/\[(\d+)\]/g, ".$1");
}
type WizardIssue = IFieldIssue & { zodIssue?: z.core.$ZodIssue; messageKey?: TranslationKey };

interface IRequestWizardProps
{
    initial?: { detail: RequestDetail; definition: PublishedRequestType; content: CreateRequest };
}
export function RequestWizard({ initial }: IRequestWizardProps = {})
{
    const { locale, t } = useI18n();
    const baseSteps = [t("requests.wType"), t("requests.wBasic"), t("requests.wDetails"), t("requests.wReview")];
    const { user, generation } = useSession();
    const returned = initial?.detail.status === "RETURNED";
    const navigate = useNavigate();
    const routeState = useLocation().state as { requestWizardStep?: number } | null;
    const [types, setTypes] = useState<PublishedRequestType[]>([]);
    const [pageNumber, setPageNumber] = useState(1);
    const [pagination, setPagination] = useState<IRequestTypeSearchResult["pagination"] | null>(null);
    const [loading, setLoading] = useState(!returned);
    const [loadVersion, setLoadVersion] = useState(0);
    const [type, setType] = useState<PublishedRequestType | null>(initial?.definition ?? null);
    const [content, setContent] = useState<CreateRequest>(initial?.content ? { ...initial.content, fields: createFieldRecord(initial.content.fields) } : { typeId: "", formDefinitionVersionId: "", title: "", justification: "", priority: "MEDIUM", fields: createFieldRecord(), lineItems: [] });
    const [step, setStep] = useState(initial ? routeState?.requestWizardStep ?? 1 : 0);
    const [issues, setIssues] = useState<WizardIssue[]>([]);
    const [errorState, setError] = useState<IMessageFailure | null>(null);
    const error = formatMessageFailure(errorState, locale);
    const [staleForm, setStaleForm] = useState(false);
    const [staleDraft, setStaleDraft] = useState(false);
    const [unavailable, setUnavailable] = useState(false);
    const [busy, setBusy] = useState(false);
    const [dirty, setDirty] = useState(false);
    const [savedMessage, setSavedMessage] = useState(false);
    const [result, setResult] = useState<RequestDetail | null>(null);
    const [savedId, setSavedId] = useState(initial?.detail.id ?? "");
    const [workingRevisionId, setWorkingRevisionId] = useState<string | null>(initial?.detail.workingRevision?.id ?? null);
    const [workingAttachments, setWorkingAttachments] = useState<AttachmentDTO[]>([]);
    const [attachmentsLoading, setAttachmentsLoading] = useState(false);
    const [attachmentsLoaded, setAttachmentsLoaded] = useState(false);
    const [attachmentsErrorState, setAttachmentsError] = useState<IMessageFailure | null>(null);
    const attachmentsError = formatMessageFailure(attachmentsErrorState, locale);
    const [attachmentsReload, setAttachmentsReload] = useState(0);
    const [attachmentOps, setAttachmentOps] = useState<IWorkingAttachmentOperationState>(IDLE_ATTACHMENT_OPERATIONS);
    const [attachmentBlockFeedback, setAttachmentBlockFeedback] = useState(false);
    const [confirming, setConfirming] = useState(false);
    const pendingFocus = useRef<string | null>(null);
    const session = useRef(new RequestEditingSession(initial?.detail, initial?.content));
    const attachmentMutationSeqRef = useRef(0);
    const dialog = useRef<HTMLDialogElement>(null);
    const stepHeading = useRef<HTMLHeadingElement>(null);
    const previousStep = useRef(step);
    const [completedStep, setCompletedStep] = useState(step);
    if (step > completedStep) setCompletedStep(step);
    const submitButton = useRef<HTMLButtonElement>(null);
    const steps = type ? [...baseSteps.slice(0, 3), t("requests.wItems"), baseSteps[3]!] : baseSteps;
    const reviewStepIndex = steps.length - 1;
    const isReviewStep = step === reviewStepIndex;
    const hasUnresolvedAttachments = attachmentOps.hasUnresolvedOperations;
    const reviewAttachmentsUnavailable = Boolean(savedId && workingRevisionId && (attachmentsLoading || Boolean(attachmentsError) || !attachmentsLoaded));
    const sessionScope = `${generation}:${user?.id ?? ""}`;
    const sessionScopeRef = useRef(sessionScope);
    useLayoutEffect(() =>
    {
        sessionScopeRef.current = sessionScope;
    }, [sessionScope]);
    const visible = type ? applicableFields(type.fields, content.fields ?? {}) : [];
    const blocker = useBlocker(dirty && !result);
    useEffect(() =>
    {
        if (initial && savedId && savedId !== initial.detail.id && !dirty)
        {
            void navigate(`/requests/${savedId}/edit`, { replace: true, state: { requestWizardStep: step } });
        }
    }, [dirty, initial, navigate, savedId, step]);
    useBeforeUnload((event) =>
    {
        if (dirty && !result)
        {
            event.preventDefault();
            event.returnValue = "";
        }
    });
    useEffect(() =>
    {
        if (blocker.state === "blocked")
        {
            if (window.confirm(t("requests.wLeave"))) blocker.proceed();
            else blocker.reset();
        }
    }, [blocker, t]);
    const typeQuery = `${loadVersion}:${pageNumber}:${returned}`;
    const [previousQuery, setPreviousQuery] = useState(typeQuery);
    if (previousQuery !== typeQuery)
    {
        setPreviousQuery(typeQuery);
        setLoading(!returned);
        setTypes([]);
        setPagination(null);
    }
    useEffect(() =>
    {
        if (returned) return;
        const controller = new AbortController();
        requestApi.types(pageNumber, controller.signal).then((values) =>
        {
            if (!controller.signal.aborted)
            {
                setTypes(values.items);
                setPagination(values.pagination);
                setError(null);
            }
        }).catch((failure: unknown) =>
        {
            if (!controller.signal.aborted) setError({ key: "requests.wLoadTypes", cause: failure });
        }).finally(() =>
        {
            if (!controller.signal.aborted) setLoading(false);
        });
        return () => controller.abort();
    }, [loadVersion, pageNumber, returned]);
    useEffect(() =>
    {
        const changedStep = previousStep.current !== step;
        previousStep.current = step;
        const focusField = pendingFocus.current;
        if (focusField)
        {
            (document.getElementById(focusField) ?? stepHeading.current)?.focus();
            pendingFocus.current = null;
        }
        else if (changedStep) stepHeading.current?.focus();
    });
    const [attachmentScope, setAttachmentScope] = useState(sessionScope);
    if (attachmentScope !== sessionScope)
    {
        setAttachmentScope(sessionScope);
        setWorkingAttachments([]);
        setAttachmentsLoading(false);
        setAttachmentsLoaded(false);
        setAttachmentsError(null);
        setAttachmentOps(IDLE_ATTACHMENT_OPERATIONS);
        setAttachmentBlockFeedback(false);
    }
    if (!hasUnresolvedAttachments && attachmentBlockFeedback) setAttachmentBlockFeedback(false);

    const attachmentQuery = savedId && workingRevisionId && user
        ? `${sessionScope}:${savedId}:${workingRevisionId}:${attachmentsReload}` : null;
    const [previousAttachmentQuery, setPreviousAttachmentQuery] = useState<string | null>(null);
    if (previousAttachmentQuery !== attachmentQuery)
    {
        setPreviousAttachmentQuery(attachmentQuery);
        setAttachmentsLoading(attachmentQuery !== null);
        setAttachmentsError(null);
        if (!attachmentQuery) setAttachmentsLoaded(false);
    }
    useEffect(() =>
    {
        if (!savedId || !workingRevisionId || !attachmentQuery) return;
        const controller = new AbortController();
        const fetchStartedAtSeq = attachmentMutationSeqRef.current;
        void readAttachments(savedId, { revisionId: workingRevisionId, pageNumber: 1, pageSize: 100 }, controller.signal, generation)
            .then((response) =>
            {
                if (!controller.signal.aborted && sessionScopeRef.current === sessionScope)
                {
                    if (attachmentMutationSeqRef.current !== fetchStartedAtSeq)
                    {
                        setAttachmentsReload((value) => value + 1);
                        return;
                    }
                    setWorkingAttachments(response.items);
                    setAttachmentsError(null);
                    setAttachmentsLoaded(true);
                }
            })
            .catch((failure: unknown) =>
            {
                if (!controller.signal.aborted && sessionScopeRef.current === sessionScope)
                {
                    setAttachmentsError({ key: "requests.wLoadAttachments", cause: failure });
                    setAttachmentsLoaded(false);
                }
            })
            .finally(() =>
            {
                if (!controller.signal.aborted && sessionScopeRef.current === sessionScope)
                {
                    setAttachmentsLoading(false);
                }
            });
        return () => controller.abort();
    }, [savedId, workingRevisionId, attachmentQuery, generation, sessionScope]);
    useEffect(() =>
    {
        if (!confirming) return;
        const panel = dialog.current;
        const trigger = submitButton.current;
        panel?.showModal();
        return () =>
        {
            panel?.close();
            trigger?.focus();
        };
    }, [confirming]);
    function update(changes: Partial<CreateRequest>): void
    {
        setContent((current) => ({ ...current, ...changes }));
        setDirty(true);
        setSavedMessage(false);
        setIssues([]);
    }
    function payload(): CreateRequest
    {
        return { ...content, lineItems: type?.supportsLineItems ? content.lineItems : [], monetaryAmount: type?.monetary && !type.supportsLineItems ? content.monetaryAmount : null, fields: createFieldRecord(visible.filter((field) => isPresent(getFieldValue(content.fields, field.key))).map((field) => [field.key, getFieldValue(content.fields, field.key)] as const)) };
    }
    function issueStep(field: string): number
    {
        if (field === "typeId" || field === "formDefinitionVersionId") return 0;
        if (field.startsWith("fields.")) return 2;
        if (field.startsWith("lineItems") || field === "monetaryAmount") return type?.supportsLineItems ? 3 : 2;
        return 1;
    }
    function showIssues(values: WizardIssue[]): boolean
    {
        setIssues(values);
        if (!values.length) return false;
        const first = values[0]!;
        setStep(issueStep(first.field));
        pendingFocus.current = fieldInputId(first.field);
        return true;
    }
    function validate(all: boolean): WizardIssue[]
    {
        const values = payload();
        const parsed = createRequestSchema.safeParse(values);
        const errors: WizardIssue[] = parsed.success ? [] : parsed.error.issues.map((issue) => ({ field: issue.path.join("."), code: "VALIDATION_ERROR", message: issue.message, zodIssue: issue }));
        if (!values.title?.trim()) errors.push({ field: "title", code: "REQUIRED", message: "", messageKey: "requests.wTitleRequired" });
        if (!values.justification?.trim()) errors.push({ field: "justification", code: "REQUIRED", message: "", messageKey: "requests.wJustificationRequired" });
        if (type) errors.push(...validateFields(type, values.fields ?? {}, true));
        if (type?.supportsLineItems && !values.lineItems?.length) errors.push({ field: "lineItems", code: "REQUIRED", message: "", messageKey: "requests.wItemRequired" });
        for (const [index, item] of (values.lineItems ?? []).entries())
        {
            if (!item.description.trim()) errors.push({ field: `lineItems.${index}.description`, code: "REQUIRED", message: "", messageKey: "requests.wItemDescriptionRequired" });
        }
        if (type?.monetary && !type.supportsLineItems && !values.monetaryAmount) errors.push({ field: "monetaryAmount", code: "REQUIRED", message: "", messageKey: "requests.wAmountRequired" });
        return errors.filter((issue) => all || issueStep(issue.field) === step);
    }
    function navigateToStep(targetStep: number): void
    {
        if (hasUnresolvedAttachments && targetStep !== step)
        {
            setAttachmentBlockFeedback(true);
            return;
        }
        if (targetStep === reviewStepIndex && savedId && workingRevisionId)
        {
            setAttachmentsLoading(true);
            setAttachmentsLoaded(false);
            setAttachmentsError(null);
            setAttachmentsReload((value) => value + 1);
        }
        setStep(targetStep);
    }
    async function save(submit = false): Promise<void>
    {
        if (!type || busy || staleDraft) return;
        if (submit && (hasUnresolvedAttachments || reviewAttachmentsUnavailable)) return;
        if (submit && showIssues(validate(true))) return;
        setBusy(true);
        setError(null);
        setSavedMessage(false);
        try
        {
            const detail = submit ? await session.current.Submit(payload()) : await session.current.Save(payload());
            setDirty(false);
            if (submit)
            {
                setResult(detail);
                setConfirming(false);
            }
            else
            {
                setSavedId(detail.id);
                setWorkingRevisionId(detail.workingRevision?.id ?? null);
                setSavedMessage(true);
            }
        }
        catch (failure)
        {
            if (isApiFailure(failure))
            {
                const view = presentLocalizedFailure(failure, t("requests.wSaveError"), locale);
                setError({ key: "requests.wSaveError", cause: failure });
                setUnavailable(view.terminal);
                if (view.terminal) setDirty(false);
                setStaleDraft(["REQUEST_STALE", "INVALID_REQUEST_TRANSITION"].includes(failure.code ?? ""));
                setSavedId(session.current.SavedId() ?? "");
                setStaleForm(failure.code === "FORM_DEFINITION_CHANGED");
                if (failure.details?.length) showIssues(failure.details);
            }
            else if (failure instanceof ZodError)
            {
                showIssues(failure.issues.map((issue) => ({ field: issue.path.join("."), code: "VALIDATION_ERROR", message: issue.message, zodIssue: issue })));
            }
            else setError({ key: "requests.wRetryError" });
            setConfirming(false);
        }
        finally
        {
            setBusy(false);
        }
    }
    function selectType(id: string): void
    {
        if (returned || type?.id === id) return;
        if (type && (dirty || session.current.HasSaved()) && !window.confirm(t("requests.wChangeType"))) return;
        const selected = types.find((item) => item.id === id) ?? null;
        setSavedId("");
        setWorkingRevisionId(null);
        setWorkingAttachments([]);
        setAttachmentsLoaded(false);
        setAttachmentsError(null);
        setAttachmentOps(IDLE_ATTACHMENT_OPERATIONS);
        setAttachmentBlockFeedback(false);
        setError(null);
        setStaleForm(false);
        setStaleDraft(false);
        setCompletedStep(0);
        setType(selected);
        session.current = new RequestEditingSession();
        setContent({ typeId: selected?.id ?? "", formDefinitionVersionId: selected?.versionId ?? "", title: "", justification: "", priority: "MEDIUM", fields: createFieldRecord(selected?.fields.filter((field) => field.defaultValue !== undefined).map((field) => [field.key, field.defaultValue] as const)), lineItems: [] });
        setDirty(true);
        setIssues([]);
        setSavedMessage(false);
    }
    async function reviewUpdatedForm(): Promise<void>
    {
        if (!type) return;
        setBusy(true);
        try
        {
            const latest = await requestApi.type(type.id);
            const obsoleteItems = !!content.lineItems?.length && !latest.supportsLineItems;
            const obsoleteAmount = content.monetaryAmount != null && (!latest.monetary || latest.supportsLineItems);
            if ((obsoleteItems || obsoleteAmount) && !window.confirm(t("requests.wChangedFields"))) return;
            setType(latest);
            update({ formDefinitionVersionId: latest.versionId,
                monetaryAmount: latest.monetary && !latest.supportsLineItems ? content.monetaryAmount : null,
                lineItems: latest.supportsLineItems ? content.lineItems : [] });
            setStaleForm(false);
            setStep(2);
            setError({ key: "requests.wReviewValues" });
        }
        catch (failure: unknown)
        {
            setError({ key: "requests.wLoadUpdated", cause: failure });
        }
        finally
        {
            setBusy(false);
        }
    }
    async function reloadDraft(): Promise<void>
    {
        if (busy || !window.confirm(t("requests.wReloadConfirm"))) return;
        setBusy(true);
        try
        {
            const restored = await session.current.Reload(generation);
            setType(restored.definition);
            setContent(restored.content);
            setSavedId(restored.detail.id);
            setWorkingRevisionId(restored.detail.workingRevision?.id ?? null);
            setWorkingAttachments([]);
            setAttachmentsLoaded(false);
            setAttachmentsError(null);
            setAttachmentOps(IDLE_ATTACHMENT_OPERATIONS);
            setAttachmentBlockFeedback(false);
            setAttachmentsReload((value) => value + 1);
            setStaleDraft(false);
            setStaleForm(false);
            setDirty(false);
            setIssues([]);
            setError(null);
            setSavedMessage(false);
            setStep(1);
        }
        catch (failure)
        {
            const view = presentLocalizedFailure(failure, t("requests.wReloadError"), locale);
            setError({ key: "requests.wReloadError", cause: failure });
            setUnavailable(view.terminal);
            if (view.terminal) setDirty(false);
        }
        finally
        {
            setBusy(false);
        }
    }
    async function ensureDraftForUpload(): Promise<{ requestId: string; workingRevisionId: string } | null>
    {
        if (!type || busy || staleDraft)
        {
            return null;
        }
        if (savedId && workingRevisionId)
        {
            return { requestId: savedId, workingRevisionId };
        }
        setBusy(true);
        setError(null);
        setSavedMessage(false);
        try
        {
            const detail = await session.current.Save(payload());
            const revisionId = detail.workingRevision?.id ?? null;
            if (!revisionId)
            {
                setError({ key: "requests.wInitError" });
                return null;
            }
            setDirty(false);
            setSavedId(detail.id);
            setWorkingRevisionId(revisionId);
            setSavedMessage(true);
            return { requestId: detail.id, workingRevisionId: revisionId };
        }
        catch (failure)
        {
            if (isApiFailure(failure))
            {
                const view = presentLocalizedFailure(failure, t("requests.wUploadSaveError"), locale);
                setError({ key: "requests.wUploadSaveError", cause: failure });
                setUnavailable(view.terminal);
                if (view.terminal) setDirty(false);
                setStaleDraft(["REQUEST_STALE", "INVALID_REQUEST_TRANSITION"].includes(failure.code ?? ""));
                setSavedId(session.current.SavedId() ?? "");
                setStaleForm(failure.code === "FORM_DEFINITION_CHANGED");
                if (failure.details?.length) showIssues(failure.details);
            }
            else if (failure instanceof ZodError)
            {
                showIssues(failure.issues.map((issue) => ({ field: issue.path.join("."), code: "VALIDATION_ERROR", message: issue.message, zodIssue: issue })));
            }
            else
            {
                setError({ key: "requests.wUploadSaveError" });
            }
            return null;
        }
        finally
        {
            setBusy(false);
        }
    }
    const review = payload();
    const reviewRowTotals = (review.lineItems ?? []).map((item) => safeItemTotal(item.quantity, item.unitAmount));
    const reviewTotal = type?.supportsLineItems
        ? (reviewRowTotals.every((total): total is string => total !== null) ? sumAmounts(reviewRowTotals) : null)
        : (review.monetaryAmount ?? null);
    function issueMessage(issue: WizardIssue): string
    {
        if (issue.messageKey) return t(issue.messageKey);
        if (issue.zodIssue) return formatZodIssue(issue.zodIssue, locale);
        const field = type?.fields.find((item) => issue.field === `fields.${item.key}`);
        return formatFieldIssue(issue, locale, field);
    }
    const errorFor = (field: string) =>
    {
        const issue = issues.find((item) => fieldInputId(item.field) === field);
        return issue ? issueMessage(issue) : undefined;
    };
    if (!user?.roles.includes("REQUESTER")) return <p role="alert">{t("requests.wDenied")}</p>;
    if (unavailable) return <div role="alert" className="space-y-3"><p>{error}</p><Link className="underline" to="/requests">{t("requests.myRequests")}</Link></div>;
    if (result) return <div className="mx-auto max-w-3xl space-y-6"><h1 className="flex items-center gap-2 text-2xl font-semibold"><CheckCircle2 aria-hidden="true" />{t("requests.wSubmitted")}</h1><RequestResult detail={result} definition={type} /><Link className="underline" to={`/requests/${result.id}`}>{t("requests.wOpenSaved")}</Link></div>;
    function basicField(name: "title" | "justification", label: string)
    {
        return <div className="space-y-2"><label htmlFor={name} className="block text-sm font-medium">{t("requests.wRequiredLabel", { label })}</label>{name === "title" ? <Input id={name} value={content[name]} onChange={(event) => update({ [name]: event.target.value })} aria-invalid={!!errorFor(name)} aria-describedby={`${name}.counter ${name}.error`} /> : <textarea id={name} className={fieldClassName} rows={4} value={content[name]} onChange={(event) => update({ [name]: event.target.value })} aria-invalid={!!errorFor(name)} aria-describedby={`${name}.error`} />}{name === "title" && <p id={`${name}.counter`} className="text-sm text-muted-foreground">{t("requests.wCharacterCount", { count: Array.from((content.title ?? "").trim()).length })}</p>}<p id={`${name}.error`} className="text-sm text-destructive">{errorFor(name)}</p></div>;
    }
    return <div className="mx-auto max-w-5xl space-y-6 sm:space-y-8">
        <header><h1 className="text-3xl font-semibold tracking-tight sm:text-4xl">{returned ? t("requests.wEditReturned") : initial ? t("requests.wEditDraft") : t("requests.newRequest")}</h1><p className="mt-2 text-sm leading-relaxed text-muted-foreground">{t("requests.wIntro")}</p></header>
        <div className="grid items-start gap-5 xl:grid-cols-[14rem_minmax(0,1fr)] xl:gap-8">
            <nav aria-label={t("requests.wSteps")} className="rounded-xl border bg-card p-4">
                <p aria-hidden="true" className="mb-3 text-xs font-medium text-muted-foreground">{t("requests.wStepCount", { current: step + 1, total: steps.length })}</p>
                <ol className="flex flex-wrap gap-1 sm:gap-2 xl:flex-col">{steps.map((label, index) => <li key={label} aria-current={index === step ? "step" : undefined} className={index === step ? "flex items-center gap-2 rounded-md bg-muted px-2 py-1.5 text-sm font-semibold" : "flex items-center gap-2 px-2 py-1.5 text-sm text-muted-foreground"}>
                    <button type="button" disabled={busy || loading || index > completedStep || (hasUnresolvedAttachments && index !== step)} onClick={() =>
                    {
                        if (hasUnresolvedAttachments && index !== step)
                        {
                            setAttachmentBlockFeedback(true);
                            return;
                        }
                        if (index > step && showIssues(validate(true).filter((issue) => issueStep(issue.field) < index))) return;
                        navigateToStep(index);
                    }} className="flex min-h-11 items-center gap-2 rounded-md text-left transition-colors hover:bg-accent focus-visible:outline-2 focus-visible:outline-ring motion-reduce:transition-none">
                        <span aria-hidden="true" className={index < step ? "flex size-6 shrink-0 items-center justify-center rounded-full border border-primary/30 bg-primary/10 text-xs tabular-nums" : "flex size-6 shrink-0 items-center justify-center rounded-full border bg-background text-xs tabular-nums"}>{index + 1}</span>
                        <span className="sr-only xl:not-sr-only">{label}{index < step ? <span className="sr-only">, {t("requests.completed")}</span> : null}</span>
                    </button>
                    {index < step && <CheckCircle2 aria-hidden="true" className="hidden size-4 shrink-0 text-primary sm:block" />}
                </li>)}</ol>
            </nav>
            <div className="min-w-0 space-y-4">
                {error && <FeedbackNotice tone="error">{error}{staleDraft && <><Button type="button" disabled={busy} onClick={() => void reloadDraft()} className="ml-2 underline">{t("requests.wReload")}</Button>{savedId && <Link className="ml-2 underline" to={`/requests/${savedId}`}>{t("requests.wOpenSaved")}</Link>}</>}{staleForm && <Button type="button" disabled={busy} onClick={() => void reviewUpdatedForm()} className="ml-2 underline">{t("requests.wReviewUpdated")}</Button>}{!types.length && <Button onClick={() => setLoadVersion((value) => value + 1)} className="ml-2 underline">{t("requests.wRetryLoading")}</Button>}</FeedbackNotice>}
                {savedMessage && <FeedbackNotice tone="success">{t(returned ? "requests.wSavedReturned" : "requests.wSaved")} <Link className="underline" to={`/requests/${savedId}/edit`}>{t("requests.wResume")}</Link></FeedbackNotice>}
                {issues.length > 0 && <ul role="alert" className="space-y-1 text-sm text-destructive">{issues.map((issue) => <li key={`${issue.field}-${issue.code}`}>{issueMessage(issue)}</li>)}</ul>}
                <ManagedForm busy={busy || loading} onSubmit={(event) =>
                {
                    event.preventDefault();
                    if (step === 3 && hasUnresolvedAttachments)
                    {
                        setAttachmentBlockFeedback(true);
                        return;
                    }
                    if (showIssues(validate(isReviewStep))) return;
                    if (isReviewStep)
                    {
                        if (hasUnresolvedAttachments || reviewAttachmentsUnavailable) return;
                        setConfirming(true);
                    }
                    else
                    {
                        navigateToStep(step + 1);
                    }
                }}>
                    <section className="space-y-6 rounded-xl border bg-card p-5 sm:p-8" aria-labelledby="request-step-heading">
                        <h2 id="request-step-heading" ref={stepHeading} tabIndex={-1} className="text-xl font-semibold tracking-tight">{steps[step]}</h2>
                        {loading ? <div role="status" className="flex min-h-32 items-center justify-center gap-3 text-sm text-muted-foreground">
                            <LoaderCircle aria-hidden="true" className="size-5 text-primary motion-safe:animate-spin" />{t("requests.wLoadingTypes")}
                        </div> : <>
                            {step === 0 && <>
                                <div className="grid gap-2">
                                    <label htmlFor="typeId" className="text-sm font-medium">{t("requests.wTypeRequired")}</label>
                                    <select id="typeId" disabled={returned} className={fieldClassName} value={type?.id ?? ""} onChange={(event) => selectType(event.target.value)} aria-invalid={!!errorFor("typeId")}>
                                        <option value="">{t("requests.wChooseType")}</option>
                                        {type && !types.some((item) => item.id === type.id) && <option value={type.id}>{resolveLocalizedText(type.name, locale)}</option>}
                                        {types.map((item) => <option key={item.id} value={item.id}>{resolveLocalizedText(item.name, locale)}</option>)}
                                    </select>
                                    {type && <div className="space-y-1 pt-1 text-sm text-muted-foreground">
                                        {type.description && <p>{resolveLocalizedText(type.description, locale)}</p>}
                                        <p>{t("requests.wVersion", { version: type.versionNumber })}</p>
                                    </div>}
                                </div>
                                {pagination && pagination.totalPages > 1 && <nav aria-label={t("requests.wTypePages")} className="flex flex-wrap items-center gap-2 border-t pt-4 text-sm">
                                    <ActionButton type="button" disabled={!pagination.hasPrevious} onClick={() => setPageNumber((value) => value - 1)}>{t("requests.wPreviousTypes")}</ActionButton>
                                    <span className="text-muted-foreground">{t("requests.wPageCount", { current: pagination.currentPage, total: pagination.totalPages })}</span>
                                    <ActionButton type="button" disabled={!pagination.hasNext} onClick={() => setPageNumber((value) => value + 1)}>{t("requests.wNextTypes")}</ActionButton>
                                </nav>}
                                {!types.length && !error && <p className="text-sm text-muted-foreground">{t("requests.wNoTypes")}</p>}
                            </>}
                            {step === 1 && <>
                                {basicField("title", t("requests.title"))}
                                {basicField("justification", t("requests.justification"))}
                                <div className="grid gap-5 border-t pt-5 sm:grid-cols-2">
                                    <div className="grid content-start gap-2">
                                        <label htmlFor="priority" className="text-sm font-medium">{t("requests.priority")}</label>
                                        <select id="priority" className={fieldClassName} value={content.priority} onChange={(event) => update({ priority: event.target.value as CreateRequest["priority"] })}>
                                            {(["LOW", "MEDIUM", "HIGH", "URGENT"] as const).map((value) => <option key={value} value={value}>{requestPriorityLabel(value, locale)}</option>)}
                                        </select>
                                    </div>
                                    <dl className="space-y-2">
                                        <dt className="text-sm font-medium">{t("requests.department")}</dt>
                                        <dd className="text-sm text-muted-foreground">{returned ? initial?.detail.department?.name ?? t("requests.unassigned") : user.department?.name ?? t("requests.wAssignDepartment")}</dd>
                                    </dl>
                                </div>
                            </>}
                            {step === 2 && <>
                                {visible.map((field) => <FieldRenderer key={field.key} field={field} locale={locale} value={getFieldValue(content.fields, field.key)} error={errorFor(`fields.${field.key}`)} onChange={(value) => update({ fields: setFieldValue(content.fields, field.key, value) })} />)}
                                {type?.monetary && !type.supportsLineItems ? <div className="grid gap-2">
                                    <label htmlFor="monetaryAmount" className="text-sm font-medium">{t("requests.wAmount")}</label>
                                    <Input id="monetaryAmount" inputMode="decimal" value={content.monetaryAmount ?? ""} onChange={(event) => update({ monetaryAmount: event.target.value || null })} aria-invalid={!!errorFor("monetaryAmount")} aria-describedby="monetaryAmount.error" />
                                    <p id="monetaryAmount.error" className="text-sm text-destructive">{errorFor("monetaryAmount")}</p>
                                </div> : !visible.length && <p className="text-sm text-muted-foreground">{t("requests.wNoFields")}</p>}
                            </>}
                            {type && step === 3 && <div className="space-y-6">
                                {type.supportsLineItems && <LineItemsEditor items={content.lineItems ?? []} onChange={(lineItems) => update({ lineItems })} errorFor={errorFor} disabled={busy} locale={locale} />}
                                <WorkingAttachmentsUploader
                                    requestId={savedId}
                                    workingRevisionId={workingRevisionId}
                                    attachments={workingAttachments}
                                    loading={attachmentsLoading}
                                    loadError={attachmentsError}
                                    canEdit={!staleDraft}
                                    disabled={busy}
                                    onEnsureDraft={ensureDraftForUpload}
                                    onUploaded={(attachment) =>
                                    {
                                        attachmentMutationSeqRef.current += 1;
                                        setWorkingAttachments((current) => current.some((item) => item.id === attachment.id) ? current : [...current, attachment]);
                                    }}
                                    onDeleted={(attachmentId) =>
                                    {
                                        attachmentMutationSeqRef.current += 1;
                                        setWorkingAttachments((current) => current.filter((item) => item.id !== attachmentId));
                                    }}
                                    onReconciled={(items) =>
                                    {
                                        attachmentMutationSeqRef.current += 1;
                                        setWorkingAttachments(items);
                                        setAttachmentsLoaded(true);
                                    }}
                                    onReload={() => setAttachmentsReload((value) => value + 1)}
                                    onOperationStateChange={setAttachmentOps}
                                />
                            </div>}
                            {step === steps.length - 1 && <div className="space-y-5 wrap-anywhere">
                                <p className="text-sm text-muted-foreground">{type ? resolveLocalizedText(type.name, locale) : ""} · {t("requests.wVersion", { version: type?.versionNumber ?? "—" })}</p>
                                <dl className="grid gap-4 sm:grid-cols-2 [&_dt]:text-sm [&_dt]:text-muted-foreground">
                                    <div className="sm:col-span-2"><dt>{t("requests.title")}</dt><dd className="font-medium">{review.title}</dd></div>
                                    <div className="sm:col-span-2"><dt>{t("requests.justification")}</dt><dd className="whitespace-pre-wrap">{review.justification}</dd></div>
                                    <div><dt>{t("requests.priority")}</dt><dd><PriorityBadge priority={review.priority ?? "MEDIUM"} /></dd></div>
                                    {returned && <div><dt>{t("requests.number")}</dt><dd>{initial?.detail.requestNumber}</dd></div>}
                                    <div><dt>{t("requests.department")}</dt><dd>{returned ? initial?.detail.department?.name ?? t("requests.unassigned") : user.department?.name ?? t("requests.unassigned")}</dd></div>
                                    {visible.map((field) =>
                                    {
                                        const raw = getFieldValue(review.fields, field.key);
                                        const option = field.constraints?.options?.find((candidate) => candidate.value === raw);
                                        const display = typeof raw === "boolean" ? t(raw ? "requests.yes" : "requests.no") : option ? resolveLocalizedText(option.label, locale) : String(raw ?? "—");
                                        return <div key={field.key}><dt>{resolveLocalizedText(field.label, locale)}</dt><dd>{display}</dd></div>;
                                    })}
                                </dl>
                                {!!review.lineItems?.length && <ul className="divide-y border-y">{review.lineItems.map((item, index) =>
                                {
                                    const rowTotal = reviewRowTotals[index];
                                    return <li key={index} className="flex flex-wrap justify-between gap-x-4 gap-y-1 py-3"><span>{item.description}</span><span className="tabular-nums text-muted-foreground">{item.quantity} × {formatMoney(item.unitAmount, "THB", locale)}{rowTotal ? ` = ${formatMoney(rowTotal, "THB", locale)}` : ""}</span></li>;
                                })}</ul>}
                                {type?.monetary && <p className="font-medium tabular-nums">{t("requests.wTotal", { amount: reviewTotal ? formatMoney(reviewTotal, "THB", locale) : "—" })}</p>}
                                <div className="space-y-2 border-t pt-4">
                                    <h3 className="text-sm font-medium text-muted-foreground">
                                        {attachmentsLoading || attachmentsError ? t("requests.wAttachments") : t("requests.wAttachmentCount", { count: workingAttachments.length })}
                                    </h3>
                                    {attachmentsLoading ? <p role="status" className="flex items-center gap-2 text-sm text-muted-foreground">
                                        <LoaderCircle aria-hidden="true" className="size-4 text-primary motion-safe:animate-spin" />
                                        {t("requests.wRefreshingAttachments")}
                                    </p> : attachmentsError ? <div role="alert" className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-destructive/60 bg-destructive/5 p-3 text-sm text-destructive">
                                        <span>{attachmentsError}</span>
                                        <ActionButton type="button" size="small" onClick={() =>
                                        {
                                            setAttachmentsLoading(true);
                                            setAttachmentsLoaded(false);
                                            setAttachmentsError(null);
                                            setAttachmentsReload((value) => value + 1);
                                        }}>{t("requests.wRetryAttachments")}</ActionButton>
                                    </div> : workingAttachments.length === 0 ? <p className="text-sm text-muted-foreground">{t("requests.wNoAttachments")}</p> : <ul aria-label={t("requests.wReviewAttachments")} className="divide-y rounded-md border">
                                        {workingAttachments.map((attachment) => <li key={attachment.id} className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 text-sm">
                                            <span className="font-medium wrap-anywhere">{attachment.fileName}</span>
                                            <span className="tabular-nums text-muted-foreground">{formatFileSize(attachment.sizeBytes)}</span>
                                        </li>)}
                                    </ul>}
                                </div>
                                <p className="rounded-lg bg-muted/60 p-4 text-sm leading-relaxed text-muted-foreground">{returned ? t("requests.wResubmitNotice") : t("requests.wSubmitNotice")}</p>
                            </div>}
                        </>}
                    </section>
                    <div className="space-y-3">
                        <div className="flex flex-wrap items-center gap-3">
                            {step > 0 && <ActionButton type="button" variant="ghost" disabled={hasUnresolvedAttachments} onClick={() => navigateToStep(step - 1)}><ChevronLeft aria-hidden="true" className="size-4" />{t("requests.wBack")}</ActionButton>}
                            <div className="ml-auto flex flex-wrap justify-end gap-2">
                                <ActionButton type="button" disabled={!type || staleDraft} aria-describedby={!type ? "save-draft-hint" : undefined} onClick={() => void save()}>{t("requests.wSaveDraft")}</ActionButton>
                                <ActionButton
                                    ref={submitButton}
                                    type="submit"
                                    variant="primary"
                                    disabled={!type || staleDraft || (step === 3 && hasUnresolvedAttachments) || (isReviewStep && (hasUnresolvedAttachments || reviewAttachmentsUnavailable))}
                                    aria-describedby={(step === 3 && hasUnresolvedAttachments) || attachmentBlockFeedback ? "attachment-lifecycle-hint" : isReviewStep && reviewAttachmentsUnavailable ? "review-attachments-hint" : undefined}
                                >
                                    {busy ? t("requests.wSaving") : isReviewStep ? returned ? t("requests.wResubmit") : t("requests.wSubmit") : t("requests.wNext")}
                                    {!isReviewStep && <ChevronRight aria-hidden="true" className="size-4" />}
                                </ActionButton>
                            </div>
                        </div>
                        {!type && <p id="save-draft-hint" className="text-right text-sm text-muted-foreground">{t("requests.wSelectTypeHint")}</p>}
                        {((step === 3 && hasUnresolvedAttachments) || attachmentBlockFeedback) && <p id="attachment-lifecycle-hint" role="status" className="text-right text-sm text-muted-foreground">{unresolvedAttachmentMessage(attachmentOps, locale)}</p>}
                        {isReviewStep && reviewAttachmentsUnavailable && <p id="review-attachments-hint" role="status" className="text-right text-sm text-muted-foreground">{t("requests.wResolveAttachments")}</p>}
                    </div>
                </ManagedForm>
            </div>
        </div>
        {confirming && <dialog ref={dialog} aria-labelledby="confirm-title" onKeyDown={trapDialogTab} onCancel={(event) =>
        {
            event.preventDefault();
            if (!busy) setConfirming(false);
        }} className="fixed inset-0 m-auto w-[calc(100%-2rem)] max-w-md space-y-5 rounded-xl border bg-background p-6 text-foreground backdrop:bg-black/50"><h2 id="confirm-title" className="text-lg font-semibold">{returned ? t("requests.wResubmitConfirm") : t("requests.wSubmitConfirm")}</h2><p className="text-sm">{returned ? t("requests.wResubmitDialog") : t("requests.wSubmitDialog")}</p><div className="flex justify-end gap-3"><Button type="button" disabled={busy} onClick={() => setConfirming(false)}>{t("requests.wKeepEditing")}</Button><Button type="button" disabled={busy} className="bg-primary px-4 py-2 text-primary-foreground" onClick={() => void save(true)}>{busy ? t("requests.wSubmitting") : returned ? t("requests.wConfirmResubmit") : t("requests.wConfirmSubmit")}</Button></div></dialog>}
    </div>;
}
