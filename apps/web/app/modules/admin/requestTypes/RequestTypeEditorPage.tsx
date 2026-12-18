import { useScopedState } from "~/lib/useScopedState";
import { FeedbackNotice } from "~/components/feedback/FeedbackNotice";
import type { z } from "zod";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link, useLocation, useNavigate, useParams } from "react-router";
import { AlertCircle, ArrowLeft, LoaderCircle, Plus } from "lucide-react";
import {
    createRequestTypeSchema,
    resolveLocalizedText,
    patchRequestTypeDraftSchema,
    type AdminRequestTypeDetail,
    type IFieldIssue,
    type PublishedRequestType,
    type RequestField,
    type RequestTypeDraftContent,
} from "@workflow/contracts";
import { isApiFailure } from "~/api/errors";
import { ActionButton } from "~/components/actions/ActionButton";
import { trapDialogTab } from "~/components/collections/CollectionDialog";
import { PageHeader } from "~/components/layout/PageHeader";
import { Input } from "~/components/ui/input";
import { useSession } from "~/modules/auth/sessionContext";
import { useI18n } from "~/lib/i18n";
import { formatErrorWithRequestId, mapErrorDetail, presentLocalizedFailure, type IMessageFailure } from "~/lib/i18n/errors";
import { formatZodIssue } from "~/lib/i18n/validation";
import type { TranslationKey } from "~/lib/i18n/en";
import { formatInstantBangkok } from "~/lib/i18n/formatters";
import {
    branchAdminRequestTypeDraft,
    createAdminRequestType,
    patchAdminRequestTypeDraft,
    publishAdminRequestType,
    readAdminRequestType,
    readRequestTypeVersion,
    RequestTypeActionAttempt,
    setAdminRequestTypeEnabled,
} from "~/services/requestTypeService";
import { FieldEditorCard } from "./FieldEditorCard";
import { RequestTypePreview } from "./RequestTypePreview";

function emptyDraft(): RequestTypeDraftContent
{
    return {
        name: { en: "" },
        monetary: false,
        supportsLineItems: false,
        fields: [],
    };
}

function emptyField(index: number): RequestField
{
    return {
        key: `field_${index + 1}`,
        kind: "TEXT",
        label: { en: `Field ${index + 1}` },
        required: false,
    };
}

function formatIssuePath(path: readonly PropertyKey[]): string
{
    let result = "";
    for (const segment of path)
    {
        if (typeof segment === "number") result += `[${segment}]`;
        else result += result ? `.${String(segment)}` : String(segment);
    }
    return result || "body";
}

export function RequestTypeEditorPage()
{
    const { id } = useParams();
    const isNew = !id;
    const navigate = useNavigate();
    const routeState = useLocation().state as { statusMessage?: { key: TranslationKey; version?: number } } | null;
    const { user, generation } = useSession();
    const { t, locale } = useI18n();
    const isAdmin = !!user?.roles.includes("ADMINISTRATOR");

    const [detail, setDetail] = useState<AdminRequestTypeDetail | null>(null);
    const [code, setCode] = useState("");
    const [draft, setDraft] = useState<RequestTypeDraftContent>(emptyDraft);
    const [dirty, setDirty] = useState(false);
    const [loadAttempt, setLoadAttempt] = useState(0);
    const loadScope = JSON.stringify([isAdmin, id, generation, loadAttempt]);
    const [loading, setLoading] = useScopedState(loadScope, !isNew);
    const [loadFailure, setLoadFailure] = useScopedState<{ value: unknown } | null>(loadScope, null);
    const loadView = loadFailure ? presentLocalizedFailure(loadFailure.value, t("admin.loadTypeFailed"), locale) : null;
    const loadError = loadView ? formatErrorWithRequestId(loadView.message, loadView.requestId, locale) : "";
    const terminalLoadError = loadView?.terminal ?? false;

    const [busy, setBusy] = useState(false);
    const [error, setError] = useState<IMessageFailure | null>(null);
    const [staleConflict, setStaleConflict] = useState(false);
    const [issues, setIssues] = useState<Array<IFieldIssue & { zodIssue?: z.core.$ZodIssue }>>([]);
    const localizedIssues = useMemo(() => issues.map((issue) => ({
        ...issue,
        message: issue.zodIssue ? formatZodIssue(issue.zodIssue, locale) : mapErrorDetail({ code: locale === "en" ? "" : issue.code, message: issue.message }, locale),
    })), [issues, locale]);
    const [statusMessage, setStatusMessage] = useState<{ key: TranslationKey; version?: number } | null>(routeState?.statusMessage ?? null);
    const [confirmPublish, setConfirmPublish] = useState(false);
    const [confirmToggle, setConfirmToggle] = useState(false);
    const [inspectedVersion, setInspectedVersion] = useState<PublishedRequestType | null>(null);

    const publishDialog = useRef<HTMLDialogElement>(null);
    const toggleDialog = useRef<HTMLDialogElement>(null);
    const attempts = useRef(new RequestTypeActionAttempt());

    useEffect(() =>
    {
        if (!isAdmin || !id) return;
        const controller = new AbortController();
        readAdminRequestType(id, controller.signal, generation).then((loaded) =>
        {
            if (controller.signal.aborted) return;
            setDetail(loaded);
            setCode(loaded.code);
            if (loaded.draft) setDraft(loaded.draft);
            else if (loaded.publishedVersion)
            {
                setDraft({
                    name: loaded.publishedVersion.name,
                    ...(loaded.publishedVersion.description ? { description: loaded.publishedVersion.description } : {}),
                    monetary: loaded.publishedVersion.monetary,
                    supportsLineItems: loaded.publishedVersion.supportsLineItems,
                    fields: loaded.publishedVersion.fields,
                });
            }
            setDirty(false);
            setStaleConflict(false);
            setError(null);
            setIssues([]);
        }).catch((failure: unknown) =>
        {
            if (controller.signal.aborted) return;
            setLoadFailure({ value: failure });
        }).finally(() =>
        {
            if (!controller.signal.aborted) setLoading(false);
        });
        return () => controller.abort();
    }, [isAdmin, id, generation, loadAttempt, setLoadFailure, setLoading]);

    useEffect(() =>
    {
        if (!confirmPublish) return;
        const panel = publishDialog.current;
        const target = document.activeElement instanceof HTMLElement && document.activeElement !== document.body ? document.activeElement : null;
        panel?.showModal();
        return () =>
        {
            panel?.close();
            if (target && target.isConnected && !target.hasAttribute("disabled")) target.focus();
        };
    }, [confirmPublish]);

    useEffect(() =>
    {
        if (!confirmToggle) return;
        const panel = toggleDialog.current;
        const target = document.activeElement instanceof HTMLElement && document.activeElement !== document.body ? document.activeElement : null;
        panel?.showModal();
        return () =>
        {
            panel?.close();
            if (target && target.isConnected && !target.hasAttribute("disabled")) target.focus();
        };
    }, [confirmToggle]);

    const markDraftDirty = useCallback(() =>
    {
        setDirty(true);
        setStatusMessage(null);
        setIssues((current) => current.length ? [] : current);
        setError(null);
    }, []);

    const handleFieldChange = useCallback((index: number, nextField: RequestField) =>
    {
        setDraft((current) => ({
            ...current,
            fields: current.fields.map((row, rowIndex) => rowIndex === index ? nextField : row),
        }));
        markDraftDirty();
    }, [markDraftDirty]);

    const handleMoveField = useCallback((index: number, delta: -1 | 1) =>
    {
        setDraft((current) =>
        {
            const target = index + delta;
            if (target < 0 || target >= current.fields.length) return current;
            const next = [...current.fields];
            const [moved] = next.splice(index, 1);
            next.splice(target, 0, moved!);
            return { ...current, fields: next };
        });
        markDraftDirty();
    }, [markDraftDirty]);

    const handleRemoveField = useCallback((index: number) =>
    {
        setDraft((current) => ({
            ...current,
            fields: current.fields.filter((_, rowIndex) => rowIndex !== index),
        }));
        markDraftDirty();
    }, [markDraftDirty]);

    if (!isAdmin)
    {
        return <div className="mx-auto max-w-5xl space-y-6">
            <div role="alert" className="space-y-3 rounded-lg border bg-card p-6">
                <p>{t("admin.adminConfigureRequired")}</p>
                <Link className="inline-block rounded-md bg-primary px-4 py-2 text-primary-foreground" to="/dashboard">{t("admin.goDashboard")}</Link>
            </div>
        </div>;
    }

    if (loading)
    {
        return <div role="status" className="flex min-h-40 items-center justify-center gap-3 text-sm text-muted-foreground">
            <LoaderCircle aria-hidden="true" className="size-5 text-primary motion-safe:animate-spin" />{t("admin.loadingTypes")}
        </div>;
    }

    if (loadError)
    {
        return <div className="mx-auto max-w-5xl space-y-4">
            <div role="alert" className="space-y-3 rounded-lg border bg-card p-6">
                <p>{loadError}</p>
                {!terminalLoadError && <ActionButton type="button" onClick={() => setLoadAttempt((value) => value + 1)}>{t("admin.retry")}</ActionButton>}
                <Link className="block underline" to="/admin/request-types">{t("admin.backTypes")}</Link>
            </div>
        </div>;
    }

    const hasDraft = isNew || detail?.draft !== null;
    const isEditable = hasDraft && !busy;

    function updateDraft(changes: Partial<RequestTypeDraftContent>): void
    {
        setDraft((current) => ({ ...current, ...changes }));
        markDraftDirty();
    }

    function applyActionFailure(failure: unknown, key: TranslationKey): void
    {
        setError({ key, cause: failure });
        if (isApiFailure(failure))
        {
            if (failure.details?.length) setIssues(failure.details);
            if (failure.status === 409) setStaleConflict(true);
        }
    }

    async function handleSaveDraft(): Promise<void>
    {
        if (!hasDraft || busy) return;
        setBusy(true);
        setError(null);
        setIssues([]);
        setStatusMessage(null);
        setStaleConflict(false);
        try
        {
            if (isNew)
            {
                const parsed = createRequestTypeSchema.safeParse({ code, ...draft });
                if (!parsed.success)
                {
                    setIssues(parsed.error.issues.map((issue) => ({ field: formatIssuePath(issue.path), code: "VALIDATION_ERROR", message: issue.message, zodIssue: issue })));
                    setError({ key: "admin.fixValidation" });
                    return;
                }
                const created = await createAdminRequestType(parsed.data, attempts.current, generation);
                attempts.current.Clear();
                setDirty(false);
                setStatusMessage({ key: "admin.draftCreated" });
                void navigate(`/admin/request-types/${created.id}`, { replace: true, state: { statusMessage: { key: "admin.draftCreated" } } });
                return;
            }

            const parsed = patchRequestTypeDraftSchema.safeParse({
                expectedVersion: detail!.version,
                name: draft.name,
                description: draft.description ?? null,
                monetary: draft.monetary,
                supportsLineItems: draft.supportsLineItems,
                fields: draft.fields,
            });
            if (!parsed.success)
            {
                setIssues(parsed.error.issues.map((issue) => ({ field: formatIssuePath(issue.path), code: "VALIDATION_ERROR", message: issue.message, zodIssue: issue })));
                setError({ key: "admin.fixValidation" });
                return;
            }
            const saved = await patchAdminRequestTypeDraft(detail!.id, parsed.data, attempts.current, generation);
            attempts.current.Clear();
            setDetail((current) => current ? {
                ...current,
                version: saved.version,
                updatedAt: saved.updatedAt,
                draft: {
                    name: saved.name,
                    ...(saved.description ? { description: saved.description } : {}),
                    monetary: saved.monetary,
                    supportsLineItems: saved.supportsLineItems,
                    fields: saved.fields,
                },
            } : current);
            setDirty(false);
            setStatusMessage({ key: "admin.draftSaved" });
        }
        catch (failure: unknown)
        {
            applyActionFailure(failure, "admin.saveDraftFailed");
        }
        finally
        {
            setBusy(false);
        }
    }

    async function handleBranchDraft(): Promise<void>
    {
        if (!detail || hasDraft || busy) return;
        setBusy(true);
        setError(null);
        setIssues([]);
        setStatusMessage(null);
        setStaleConflict(false);
        try
        {
            const branched = await branchAdminRequestTypeDraft(detail.id, { expectedVersion: detail.version }, attempts.current, generation);
            attempts.current.Clear();
            const branchedDraft: RequestTypeDraftContent = {
                name: branched.name,
                ...(branched.description ? { description: branched.description } : {}),
                monetary: branched.monetary,
                supportsLineItems: branched.supportsLineItems,
                fields: branched.fields,
            };
            setDraft(branchedDraft);
            setDetail((current) => current ? { ...current, version: branched.version, updatedAt: branched.updatedAt, draft: branchedDraft } : current);
            setDirty(false);
            setStatusMessage({ key: "admin.draftBranched" });
        }
        catch (failure: unknown)
        {
            applyActionFailure(failure, "admin.branchFailed");
        }
        finally
        {
            setBusy(false);
        }
    }

    async function handlePublish(): Promise<void>
    {
        if (!detail || !hasDraft || busy) return;
        setBusy(true);
        setError(null);
        setIssues([]);
        setStatusMessage(null);
        setStaleConflict(false);
        try
        {
            const published = await publishAdminRequestType(detail.id, { expectedVersion: detail.version }, attempts.current, generation);
            attempts.current.Clear();
            setConfirmPublish(false);
            setStatusMessage({ key: "admin.publishedNumber", version: published.versionNumber });
            setLoadAttempt((value) => value + 1);
        }
        catch (failure: unknown)
        {
            setConfirmPublish(false);
            applyActionFailure(failure, "admin.publishFailed");
        }
        finally
        {
            setBusy(false);
        }
    }

    async function handleToggleEnabled(): Promise<void>
    {
        if (!detail || busy) return;
        setBusy(true);
        setError(null);
        setStatusMessage(null);
        setStaleConflict(false);
        try
        {
            const updated = await setAdminRequestTypeEnabled(detail.id, !detail.isEnabled, { expectedVersion: detail.version }, attempts.current, generation);
            attempts.current.Clear();
            setConfirmToggle(false);
            setStatusMessage({ key: updated.isEnabled ? "admin.typeEnabled" : "admin.typeDisabled" });
            setDetail((current) => current ? {
                ...current,
                isEnabled: updated.isEnabled,
                version: updated.version,
                updatedAt: updated.updatedAt,
                publishedVersion: current.publishedVersion ? { ...current.publishedVersion, isEnabled: updated.isEnabled } : null,
            } : current);
        }
        catch (failure: unknown)
        {
            setConfirmToggle(false);
            applyActionFailure(failure, "admin.updateStatusFailed");
        }
        finally
        {
            setBusy(false);
        }
    }

    async function inspectVersion(versionId: string): Promise<void>
    {
        if (!detail) return;
        try
        {
            setInspectedVersion(await readRequestTypeVersion(detail.id, versionId, undefined, generation));
        }
        catch (failure: unknown)
        {
            applyActionFailure(failure, "admin.loadVersionFailed");
        }
    }

    const issueFor = (field: string) =>
    {
        return localizedIssues.find((item) => item.field === field)?.message;
    };
    const errorView = error ? presentLocalizedFailure(error.cause, t(error.key), locale) : null;
    const errorMessage = errorView ? formatErrorWithRequestId(isApiFailure(error?.cause) && locale === "en" ? mapErrorDetail({ code: "", message: error.cause.message }, locale) : errorView.message, errorView.requestId, locale) : "";
    const nextVersionNumber = (detail?.publishedVersion?.versionNumber ?? 0) + 1;

    return <div className="mx-auto max-w-7xl space-y-6">
        <Link to="/admin/request-types" className="inline-flex min-h-11 items-center gap-2 text-sm font-medium text-primary hover:underline">
            <ArrowLeft aria-hidden="true" className="size-4" />{t("admin.requestTypes")}
        </Link>

        <PageHeader
            title={isNew ? t("admin.newRequestType") : t("admin.configurationTitle", { code: detail?.code ?? code })}
            description={detail ? t("admin.editorState", { version: detail.version, state: detail.isEnabled ? t("admin.enabled") : t("admin.disabled"), published: detail.publishedVersion ? t("admin.publishedV", { version: detail.publishedVersion.versionNumber }) : t("admin.unpublished"), draft: detail.draft ? ` · ${t("admin.activeDraft")}` : "" }) : t("admin.editorDescription")}
            actions={<div className="flex flex-wrap items-center gap-2">
                {!isNew && detail && <ActionButton type="button" disabled={busy} onClick={() => setConfirmToggle(true)}>{detail.isEnabled ? t("admin.disable") : t("admin.enable")}</ActionButton>}
                {!isNew && !hasDraft && <ActionButton type="button" variant="primary" disabled={busy} onClick={() => void handleBranchDraft()}>{t("admin.createDraft")}</ActionButton>}
                {hasDraft && <ActionButton type="button" variant="primary" disabled={busy} onClick={() => void handleSaveDraft()}>{busy ? t("admin.saving") : t("admin.saveDraft")}</ActionButton>}
                {!isNew && hasDraft && <ActionButton type="button" disabled={busy || dirty} onClick={() => setConfirmPublish(true)}>{t("admin.publishVersion")}</ActionButton>}
            </div>}
        />

        {hasDraft && !isNew && dirty && <p className="text-xs text-muted-foreground">{t("admin.saveBeforePublish")}</p>}

        {error && <div role="alert" className="space-y-2 rounded-lg border border-destructive bg-destructive/5 p-4 text-sm">
            <p className="font-medium text-destructive"><AlertCircle aria-hidden="true" className="mr-2 inline size-4" />{errorMessage}</p>
            {issues.length > 0 && <ul className="list-disc space-y-1 pl-5 text-xs text-destructive">
                {localizedIssues.map((issue, index) => <li key={`${issue.field}-${index}`}>{issue.field}: {issue.message}</li>)}
            </ul>}
            {staleConflict && !isNew && <ActionButton type="button" size="small" onClick={() => setLoadAttempt((value) => value + 1)}>{t("admin.reloadLatest")}</ActionButton>}
        </div>}

        {statusMessage && <FeedbackNotice tone="success">
            {t(statusMessage.key, statusMessage.version === undefined ? undefined : { version: statusMessage.version })}
        </FeedbackNotice>}

        <div className="grid items-start gap-6 xl:grid-cols-[minmax(0,1fr)_24rem]">
            <div className="space-y-6">
                <section aria-label={t("admin.typeMetadata")} className="space-y-4 rounded-xl border bg-card p-5">
                    <h2 className="text-lg font-semibold">{t("admin.metadataMonetary")}</h2>
                    <div className="grid gap-4 sm:grid-cols-2">
                        <div className="grid gap-1.5">
                            <label htmlFor="type-code" className="text-sm font-medium">{t("admin.typeCodeRequired")}</label>
                            <Input id="type-code" disabled={!isNew || busy} value={code} aria-invalid={!!issueFor("code")} onChange={(event) =>
                            {
                                setCode(event.target.value);
                                setDirty(true);
                            }} />
                            {issueFor("code") && <p className="text-xs text-destructive">{issueFor("code")}</p>}
                        </div>
                        <div className="grid gap-1.5">
                            <label htmlFor="type-name-en" className="text-sm font-medium">{t("admin.englishNameRequired")}</label>
                            <Input id="type-name-en" disabled={!isEditable} value={draft.name.en} aria-invalid={!!issueFor("name.en")} onChange={(event) => updateDraft({ name: { ...draft.name, en: event.target.value } })} />
                            {issueFor("name.en") && <p className="text-xs text-destructive">{issueFor("name.en")}</p>}
                        </div>
                        <div className="grid gap-1.5">
                            <label htmlFor="type-name-th" className="text-sm font-medium">{t("admin.thaiNameOptional")}</label>
                            <Input id="type-name-th" disabled={!isEditable} value={draft.name.th ?? ""} onChange={(event) =>
                            {
                                const th = event.target.value;
                                updateDraft({ name: th ? { en: draft.name.en, th } : { en: draft.name.en } });
                            }} />
                        </div>
                        <div className="grid gap-1.5">
                            <label htmlFor="type-desc-en" className="text-sm font-medium">{t("admin.englishDescriptionOptional")}</label>
                            <Input id="type-desc-en" disabled={!isEditable} value={draft.description?.en ?? ""} onChange={(event) =>
                            {
                                const en = event.target.value;
                                const th = draft.description?.th;
                                updateDraft({ description: en ? { en, ...(th ? { th } : {}) } : undefined });
                            }} />
                        </div>
                        <div className="grid gap-1.5">
                            <label htmlFor="type-desc-th" className="text-sm font-medium">{t("admin.thaiDescriptionOptional")}</label>
                            <Input
                                id="type-desc-th"
                                disabled={!isEditable || !draft.description?.en.trim()}
                                placeholder={!draft.description?.en.trim() ? t("admin.englishDescriptionFirst") : undefined}
                                value={draft.description?.th ?? ""}
                                onChange={(event) =>
                                {
                                    const th = event.target.value;
                                    if (!draft.description?.en.trim()) return;
                                    updateDraft({ description: th ? { en: draft.description.en, th } : { en: draft.description.en } });
                                }}
                            />
                        </div>
                    </div>
                    <div className="flex flex-wrap gap-6 border-t pt-4">
                        <label className="inline-flex items-center gap-2 text-sm font-medium">
                            <input
                                type="checkbox"
                                className="size-4 rounded border"
                                disabled={!isEditable}
                                checked={draft.monetary}
                                onChange={(event) =>
                                {
                                    const monetary = event.target.checked;
                                    updateDraft({ monetary, supportsLineItems: monetary ? draft.supportsLineItems : false });
                                }}
                            />
                            {t("admin.monetaryRequest")}
                        </label>
                        <label className="inline-flex items-center gap-2 text-sm font-medium">
                            <input
                                type="checkbox"
                                className="size-4 rounded border"
                                disabled={!isEditable || !draft.monetary}
                                checked={draft.supportsLineItems}
                                onChange={(event) => updateDraft({ supportsLineItems: event.target.checked })}
                            />
                            {t("admin.enableLineItems")}
                        </label>
                    </div>
                </section>

                <section aria-label={t("admin.configuredFields")} className="space-y-4">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                        <div>
                            <h2 className="text-lg font-semibold">{t("admin.fieldCount", { count: draft.fields.length })}</h2>
                            <p className="text-xs text-muted-foreground">{t("admin.orderFields")}</p>
                        </div>
                        <ActionButton
                            type="button"
                            disabled={!isEditable || draft.fields.length >= 50}
                            onClick={() => updateDraft({ fields: [...draft.fields, emptyField(draft.fields.length)] })}
                        >
                            <Plus aria-hidden="true" className="size-4" />{t("admin.addField")}
                        </ActionButton>
                    </div>
                    {draft.fields.length === 0 ? <p className="rounded-xl border border-dashed bg-card p-6 text-sm text-muted-foreground">{t("admin.noFields")}</p> : <div className="space-y-4">
                        {draft.fields.map((field, index) => (
                            <FieldEditorCard
                                key={index}
                                field={field}
                                index={index}
                                totalFields={draft.fields.length}
                                otherFields={draft.fields.filter((_, otherIndex) => otherIndex !== index)}
                                disabled={!isEditable}
                                issues={localizedIssues}
                                onFieldChange={handleFieldChange}
                                onMoveField={handleMoveField}
                                onRemoveField={handleRemoveField}
                            />
                        ))}
                    </div>}
                </section>

                {!isNew && detail && detail.versions.length > 0 && <section aria-label={t("admin.publishedVersions")} className="space-y-3 rounded-xl border bg-card p-5">
                    <h2 className="text-lg font-semibold">{t("admin.immutableVersions")}</h2>
                    <ul className="divide-y">
                        {detail.versions.map((version) => <li key={version.versionId} className="flex flex-wrap items-center justify-between gap-2 py-2.5 text-sm">
                            <span>{t("admin.version")} {version.versionNumber}{detail.publishedVersion?.versionId === version.versionId ? ` ${t("admin.versionActive")}` : ""} · <time dateTime={version.publishedAt}>{formatInstantBangkok(version.publishedAt, locale)}</time></span>
                            <ActionButton type="button" size="small" onClick={() => void inspectVersion(version.versionId)}>{t("admin.inspectVersion", { version: version.versionNumber })}</ActionButton>
                        </li>)}
                    </ul>
                    {inspectedVersion && <div className="rounded-lg border bg-muted/30 p-3 text-xs">
                        <p className="font-medium">{t("admin.versionSnapshot", { version: inspectedVersion.versionNumber, count: inspectedVersion.fields.length })}</p>
                        <p className="text-muted-foreground">{t("admin.name")}: {resolveLocalizedText(inspectedVersion.name, locale)} · {t("admin.monetary")}: {inspectedVersion.monetary ? t("admin.yes") : t("admin.no")} · {t("admin.lineItems")}: {inspectedVersion.supportsLineItems ? t("admin.yes") : t("admin.no")}</p>
                    </div>}
                </section>}
            </div>

            <RequestTypePreview code={code} definition={draft} />
        </div>

        {confirmPublish && <dialog ref={publishDialog} aria-labelledby="publish-type-title" onKeyDown={trapDialogTab} onCancel={(event) =>
        {
            event.preventDefault();
            if (!busy) setConfirmPublish(false);
        }} className="fixed inset-0 m-auto w-[calc(100%-2rem)] max-w-md space-y-4 rounded-xl border bg-background p-6 text-foreground backdrop:bg-black/50">
            <h2 id="publish-type-title" className="text-lg font-semibold">{t("admin.publishQuestion", { version: nextVersionNumber })}</h2>
            <p className="text-sm text-muted-foreground">{t("admin.publishExplanation", { version: nextVersionNumber })}</p>
            <div className="flex justify-end gap-2">
                <ActionButton type="button" variant="outline" disabled={busy} onClick={() => setConfirmPublish(false)}>{t("admin.cancel")}</ActionButton>
                <ActionButton type="button" variant="primary" disabled={busy} onClick={() => void handlePublish()}>{busy ? t("admin.publishing") : t("admin.confirmPublish")}</ActionButton>
            </div>
        </dialog>}

        {confirmToggle && detail && <dialog ref={toggleDialog} aria-labelledby="toggle-detail-title" onKeyDown={trapDialogTab} onCancel={(event) =>
        {
            event.preventDefault();
            if (!busy) setConfirmToggle(false);
        }} className="fixed inset-0 m-auto w-[calc(100%-2rem)] max-w-md space-y-4 rounded-xl border bg-background p-6 text-foreground backdrop:bg-black/50">
            <h2 id="toggle-detail-title" className="text-lg font-semibold">{detail.isEnabled ? t("admin.disableTypeQuestion") : t("admin.enableTypeQuestion")}</h2>
            <p className="text-sm text-muted-foreground">{detail.isEnabled ? t("admin.disableDetail") : t("admin.enableDetail")}</p>
            <div className="flex justify-end gap-2">
                <ActionButton type="button" variant="outline" disabled={busy} onClick={() => setConfirmToggle(false)}>{t("admin.cancel")}</ActionButton>
                <ActionButton type="button" variant="primary" disabled={busy} onClick={() => void handleToggleEnabled()}>{busy ? t("admin.updating") : detail.isEnabled ? t("admin.confirmDisable") : t("admin.confirmEnable")}</ActionButton>
            </div>
        </dialog>}
    </div>;
}
