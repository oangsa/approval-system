import { useI18n } from "~/lib/i18n";
import { presentLocalizedFailure, type IMessageFailure } from "~/lib/i18n/errors";
import { formatInstantBangkok } from "~/lib/i18n/formatters";
import { useCallback, useEffect, useId, useMemo, useRef, useState, type FormEvent } from "react";
import { AlertCircle, Download, FileText, LoaderCircle, MessageSquare, Send } from "lucide-react";
import {
    MAX_COMMENT_BODY_LENGTH,
    createCommentSchema,
    type AttachmentDTO,
    type CommentDTO,
    type IRequestTypeSearchResult,
    type RequestDetail,
    type RevisionMetadata,
} from "@workflow/contracts";
import { ActionButton } from "~/components/actions/ActionButton";
import { useSession } from "~/modules/auth/sessionContext";
import { addComment, downloadRequestAttachment, readAttachments, readComments, readRevisions } from "~/services/requestService";
import { WorkingAttachmentsUploader } from "./WorkingAttachmentsUploader";
import { formatFileSize } from "./requestPresentation";

interface ICollaborationFailure extends IMessageFailure
{
    mode?: "collaboration";
}

export interface IDiscussionFilesPanelProps
{
    detail: RequestDetail;
}

type Pagination = IRequestTypeSearchResult["pagination"];

interface ICommentsState
{
    scope: string;
    items: CommentDTO[];
    pagination: Pagination;
}

interface IWorkingAttachmentsState
{
    scope: string;
    items: AttachmentDTO[];
}

interface ISubmittedRevisionsState
{
    scope: string;
    items: RevisionMetadata[];
    pagination: Pagination;
}

interface ISubmittedAttachmentsState
{
    scope: string;
    revisionId: string;
    items: AttachmentDTO[];
}

export function DiscussionFilesPanel({ detail }: IDiscussionFilesPanelProps)
{
    const { t, locale } = useI18n();
    const { user, generation } = useSession();
    const signedIn = Boolean(user);
    const sessionScope = `${generation}:${user?.id ?? ""}:${detail.id}`;
    const sessionScopeRef = useRef(sessionScope);
    sessionScopeRef.current = sessionScope;

    const commentInputId = useId();
    const commentCounterId = useId();
    const commentErrorId = useId();
    const commentTextareaRef = useRef<HTMLTextAreaElement>(null);
    const activeControllersRef = useRef<Set<AbortController>>(new Set());

    const [commentPage, setCommentPage] = useState(1);
    const [commentAttempt, setCommentAttempt] = useState(0);
    const [commentsState, setCommentsState] = useState<{ requestScope: string; data?: ICommentsState; error?: ICollaborationFailure } | null>(null);

    const [draftBody, setDraftBody] = useState("");
    const [submittingComment, setSubmittingComment] = useState(false);
    const [commentSubmitFailure, setCommentSubmitError] = useState<ICollaborationFailure | null>(null);

    const [workingAttempt, setWorkingAttempt] = useState(0);
    const [workingState, setWorkingState] = useState<{ requestScope: string; data?: IWorkingAttachmentsState; error?: ICollaborationFailure } | null>(null);

    const [revisionPage, setRevisionPage] = useState(1);
    const [revisionAttempt, setRevisionAttempt] = useState(0);
    const [revisionsState, setRevisionsState] = useState<{ requestScope: string; data?: ISubmittedRevisionsState; error?: ICollaborationFailure } | null>(null);
    const [selectedRevisionId, setSelectedRevisionId] = useState<string | null>(null);

    const [submittedAttachmentAttempt, setSubmittedAttachmentAttempt] = useState(0);
    const [submittedAttachmentsState, setSubmittedAttachmentsState] = useState<{ requestScope: string; data?: ISubmittedAttachmentsState; error?: ICollaborationFailure } | null>(null);

    const [downloadingId, setDownloadingId] = useState<string | null>(null);
    const [downloadFailure, setDownloadError] = useState<ICollaborationFailure | null>(null);

    const isOwnerAccount = Boolean(user && detail.requester.id === user.id);
    const isRequesterOwner = Boolean(user && isOwnerAccount && user.roles.includes("REQUESTER"));
    const isCurrentReviewerParticipant = Boolean(
        user
        && !isOwnerAccount
        && user.roles.includes("REVIEWER")
        && detail.status === "PENDING",
    );
    const hasWorkingRevision = (detail.status === "DRAFT" || detail.status === "RETURNED") && detail.workingRevision !== null;
    const canViewWorking = isOwnerAccount && hasWorkingRevision;
    const canEditWorking = isRequesterOwner && hasWorkingRevision;
    const workingRevisionId = detail.workingRevision?.id ?? null;
    const hasSubmittedRevisions = detail.submittedRevision !== null || detail.revisionNumber !== null;

    const abortActionControllers = useCallback(() =>
    {
        for (const controller of activeControllersRef.current)
        {
            controller.abort();
        }
        activeControllersRef.current.clear();
    }, []);

    useEffect(() =>
    {
        setCommentPage(1);
        setCommentAttempt(0);
        setCommentsState(null);
        setDraftBody("");
        setSubmittingComment(false);
        setCommentSubmitError(null);
        setWorkingAttempt(0);
        setWorkingState(null);
        setRevisionPage(1);
        setRevisionAttempt(0);
        setRevisionsState(null);
        setSelectedRevisionId(null);
        setSubmittedAttachmentAttempt(0);
        setSubmittedAttachmentsState(null);
        setDownloadingId(null);
        setDownloadError(null);
        return () =>
        {
            abortActionControllers();
        };
    }, [sessionScope, abortActionControllers]);

    const commentsRequestScope = `${sessionScope}:${commentPage}:${commentAttempt}`;
    useEffect(() =>
    {
        if (!signedIn)
        {
            return;
        }
        const controller = new AbortController();
        void readComments(detail.id, { pageNumber: commentPage, pageSize: 20 }, controller.signal, generation)
            .then((result) =>
            {
                if (!controller.signal.aborted && sessionScopeRef.current === sessionScope)
                {
                    setCommentsState({
                        requestScope: commentsRequestScope,
                        data: { scope: sessionScope, items: result.items, pagination: result.pagination },
                    });
                }
            })
            .catch((failure: unknown) =>
            {
                if (!controller.signal.aborted && sessionScopeRef.current === sessionScope)
                {
                    setCommentsState({
                        requestScope: commentsRequestScope,
                        error: { key: "requests.loadCommentsError", cause: failure },
                    });
                }
            });
        return () => controller.abort();
    }, [signedIn, detail.id, commentPage, generation, sessionScope, commentsRequestScope]);

    const workingRequestScope = `${sessionScope}:${workingRevisionId ?? ""}:${workingAttempt}`;
    useEffect(() =>
    {
        if (!signedIn || !canViewWorking || !workingRevisionId)
        {
            return;
        }
        const controller = new AbortController();
        void readAttachments(detail.id, { revisionId: workingRevisionId, pageNumber: 1, pageSize: 100 }, controller.signal, generation)
            .then((result) =>
            {
                if (!controller.signal.aborted && sessionScopeRef.current === sessionScope)
                {
                    setWorkingState({
                        requestScope: workingRequestScope,
                        data: {
                            scope: sessionScope,
                            items: result.items.filter((item) => item.workingOrSubmittedRevisionId === workingRevisionId),
                        },
                    });
                }
            })
            .catch((failure: unknown) =>
            {
                if (!controller.signal.aborted && sessionScopeRef.current === sessionScope)
                {
                    setWorkingState({
                        requestScope: workingRequestScope,
                        error: { key: "requests.wLoadAttachments", cause: failure },
                    });
                }
            });
        return () => controller.abort();
    }, [signedIn, canViewWorking, detail.id, workingRevisionId, generation, sessionScope, workingRequestScope]);

    const revisionsRequestScope = `${sessionScope}:${detail.submittedRevision?.id ?? ""}:${detail.revisionNumber ?? ""}:${revisionPage}:${revisionAttempt}`;
    useEffect(() =>
    {
        if (!signedIn || !hasSubmittedRevisions)
        {
            return;
        }
        const controller = new AbortController();
        void readRevisions(detail.id, revisionPage, controller.signal, generation)
            .then((result) =>
            {
                if (!controller.signal.aborted && sessionScopeRef.current === sessionScope)
                {
                    setRevisionsState({
                        requestScope: revisionsRequestScope,
                        data: { scope: sessionScope, items: result.items, pagination: result.pagination },
                    });
                }
            })
            .catch((failure: unknown) =>
            {
                if (!controller.signal.aborted && sessionScopeRef.current === sessionScope)
                {
                    setRevisionsState({
                        requestScope: revisionsRequestScope,
                        error: { key: "requests.loadRevisionsSubmittedError", cause: failure },
                    });
                }
            });
        return () => controller.abort();
    }, [signedIn, hasSubmittedRevisions, detail.id, revisionPage, generation, sessionScope, revisionsRequestScope]);

    const currentComments = commentsState?.requestScope === commentsRequestScope ? commentsState : null;
    const loadedComments = currentComments?.data?.scope === sessionScope ? currentComments.data : null;

    const currentWorking = workingState?.requestScope === workingRequestScope ? workingState : null;
    const workingAttachments = currentWorking?.data?.scope === sessionScope ? currentWorking.data.items : [];

    const currentRevisions = revisionsState?.requestScope === revisionsRequestScope ? revisionsState : null;
    const loadedRevisions = currentRevisions?.data?.scope === sessionScope ? currentRevisions.data : null;

    const activeRevision = useMemo(() =>
    {
        if (!loadedRevisions || loadedRevisions.items.length === 0)
        {
            return null;
        }
        if (selectedRevisionId)
        {
            const found = loadedRevisions.items.find((item) => item.id === selectedRevisionId);
            if (found)
            {
                return found;
            }
        }
        if (detail.submittedRevision)
        {
            const currentSubmitted = loadedRevisions.items.find((item) => item.id === detail.submittedRevision?.id);
            if (currentSubmitted)
            {
                return currentSubmitted;
            }
        }
        return loadedRevisions.items[0] ?? null;
    }, [loadedRevisions, selectedRevisionId, detail.submittedRevision]);

    const activeRevisionId = activeRevision?.id ?? null;
    const submittedAttachmentsRequestScope = `${sessionScope}:${activeRevisionId ?? ""}:${submittedAttachmentAttempt}`;
    useEffect(() =>
    {
        if (!signedIn || !activeRevisionId)
        {
            return;
        }
        const controller = new AbortController();
        void readAttachments(detail.id, { revisionId: activeRevisionId, pageNumber: 1, pageSize: 100 }, controller.signal, generation)
            .then((result) =>
            {
                if (!controller.signal.aborted && sessionScopeRef.current === sessionScope)
                {
                    setSubmittedAttachmentsState({
                        requestScope: submittedAttachmentsRequestScope,
                        data: {
                            scope: sessionScope,
                            revisionId: activeRevisionId,
                            items: result.items.filter((item) => item.workingOrSubmittedRevisionId === activeRevisionId),
                        },
                    });
                }
            })
            .catch((failure: unknown) =>
            {
                if (!controller.signal.aborted && sessionScopeRef.current === sessionScope)
                {
                    setSubmittedAttachmentsState({
                        requestScope: submittedAttachmentsRequestScope,
                        error: { key: "requests.loadSubmittedFilesError", cause: failure },
                    });
                }
            });
        return () => controller.abort();
    }, [signedIn, detail.id, activeRevisionId, generation, sessionScope, submittedAttachmentsRequestScope]);

    const currentSubmittedAttachments = submittedAttachmentsState?.requestScope === submittedAttachmentsRequestScope ? submittedAttachmentsState : null;
    const loadedSubmittedAttachments = currentSubmittedAttachments?.data?.scope === sessionScope
        && currentSubmittedAttachments.data.revisionId === activeRevisionId
        ? currentSubmittedAttachments.data.items
        : null;

    async function handleCommentSubmit(event: FormEvent<HTMLFormElement>): Promise<void>
    {
        event.preventDefault();
        if (submittingComment || !signedIn)
        {
            return;
        }
        const parsed = createCommentSchema.safeParse({ body: draftBody });
        if (!parsed.success)
        {
            const trimmedLength = draftBody.trim().length;
            setCommentSubmitError({ key: trimmedLength === 0 ? "requests.commentRequired" : "requests.commentTooLong" });
            commentTextareaRef.current?.focus();
            return;
        }

        const activeScope = sessionScope;
        const controller = new AbortController();
        activeControllersRef.current.add(controller);
        setSubmittingComment(true);
        setCommentSubmitError(null);

        try
        {
            const created = await addComment(detail.id, parsed.data, controller.signal, generation);
            if (sessionScopeRef.current !== activeScope || controller.signal.aborted)
            {
                return;
            }
            setDraftBody("");

            const snapshot = loadedComments;
            if (snapshot && !snapshot.pagination.hasNext && snapshot.items.length < snapshot.pagination.pageSize)
            {
                const alreadyExists = snapshot.items.some((item) => item.id === created.id);
                const nextItems = alreadyExists ? snapshot.items : [...snapshot.items, created];
                const nextTotalCount = alreadyExists ? snapshot.pagination.totalCount : snapshot.pagination.totalCount + 1;
                setCommentsState({
                    requestScope: commentsRequestScope,
                    data: {
                        scope: activeScope,
                        items: nextItems,
                        pagination: {
                            ...snapshot.pagination,
                            totalCount: nextTotalCount,
                            totalPages: Math.max(1, Math.ceil(nextTotalCount / snapshot.pagination.pageSize)),
                        },
                    },
                });
            }
            else if (snapshot)
            {
                const nextTotalCount = snapshot.pagination.totalCount + 1;
                const lastPage = Math.max(1, Math.ceil(nextTotalCount / snapshot.pagination.pageSize));
                if (lastPage !== commentPage)
                {
                    setCommentPage(lastPage);
                }
                else
                {
                    setCommentAttempt((value) => value + 1);
                }
            }
            else
            {
                setCommentAttempt((value) => value + 1);
            }
        }
        catch (failure)
        {
            if (sessionScopeRef.current !== activeScope || controller.signal.aborted)
            {
                return;
            }
            setCommentSubmitError({ key: "requests.postCommentError", cause: failure, mode: "collaboration" });
        }
        finally
        {
            activeControllersRef.current.delete(controller);
            if (sessionScopeRef.current === activeScope)
            {
                setSubmittingComment(false);
            }
        }
    }

    async function handleDownload(attachment: AttachmentDTO): Promise<void>
    {
        if (downloadingId || !signedIn)
        {
            return;
        }
        const activeScope = sessionScope;
        const controller = new AbortController();
        activeControllersRef.current.add(controller);
        setDownloadingId(attachment.id);
        setDownloadError(null);
        try
        {
            await downloadRequestAttachment(attachment.id, attachment.fileName, controller.signal, generation);
        }
        catch (failure)
        {
            if (sessionScopeRef.current !== activeScope || controller.signal.aborted)
            {
                return;
            }
            setDownloadError({ key: "requests.downloadError", cause: failure, mode: "collaboration" });
        }
        finally
        {
            activeControllersRef.current.delete(controller);
            if (sessionScopeRef.current === activeScope)
            {
                setDownloadingId(null);
            }
        }
    }

    function handleWorkingUploaded(attachment: AttachmentDTO): void
    {
        setWorkingState((current) =>
        {
            const existing = current?.requestScope === workingRequestScope && current.data ? current.data.items : [];
            if (existing.some((item) => item.id === attachment.id))
            {
                return current;
            }
            return {
                requestScope: workingRequestScope,
                data: { scope: sessionScope, items: [...existing, attachment] },
            };
        });
    }

    function handleWorkingDeleted(attachmentId: string): void
    {
        setWorkingState((current) =>
        {
            if (!current || current.requestScope !== workingRequestScope || !current.data)
            {
                return current;
            }
            return {
                requestScope: workingRequestScope,
                data: { scope: sessionScope, items: current.data.items.filter((item) => item.id !== attachmentId) },
            };
        });
    }

    function handleWorkingReconciled(serverWorkingItems: AttachmentDTO[]): void
    {
        setWorkingState({
            requestScope: workingRequestScope,
            data: {
                scope: sessionScope,
                items: serverWorkingItems.filter((item) => item.workingOrSubmittedRevisionId === workingRevisionId),
            },
        });
    }

    function present(error: ICollaborationFailure | null | undefined)
    {
        if (!error) return null;
        const fallback = error.key === "requests.commentTooLong"
            ? t("requests.commentTooLong", { max: MAX_COMMENT_BODY_LENGTH })
            : t(error.key);
        return presentLocalizedFailure(error.cause, fallback, locale, error.mode);
    }
    const commentSubmitError = present(commentSubmitFailure);
    const downloadError = present(downloadFailure);
    const commentListError = present(currentComments?.error);
    const canPostComment = Boolean(loadedComments) && !commentListError?.terminal && (isRequesterOwner || isCurrentReviewerParticipant);
    const workingListError = present(currentWorking?.error);
    const revisionsError = present(currentRevisions?.error);
    const submittedListError = present(currentSubmittedAttachments?.error);
    const activeRevisionLabel = activeRevision ? t("requests.revision", { number: activeRevision.revisionNumber }) : null;

    return <div className="space-y-8 rounded-xl border bg-card p-5 sm:p-8">
        <section aria-label={t("requests.discussionTitle")} className="space-y-4">
            <div className="space-y-1">
                <h2 className="flex items-center gap-2 text-lg font-semibold">
                    <MessageSquare aria-hidden="true" className="size-5 text-primary" />
                    {t("requests.discussionTitle")}
                </h2>
                <p className="rounded-md bg-muted/60 px-3 py-2 text-sm text-muted-foreground">
                    {t("requests.discussionNotice")}
                </p>
            </div>

            {commentListError ? <div role="alert" className="space-y-2 rounded-md border border-destructive/60 bg-destructive/5 p-4 text-sm text-destructive">
                <p>{commentListError.message}</p>
                {commentListError.requestId && <p className="text-xs text-muted-foreground">{t("requests.requestId", { id: commentListError.requestId })}</p>}
                {!commentListError.terminal && <ActionButton type="button" size="small" onClick={() => setCommentAttempt((value) => value + 1)}>{t("requests.retryComments")}</ActionButton>}
            </div> : !loadedComments ? <p role="status" className="flex items-center gap-2 text-sm text-muted-foreground">
                <LoaderCircle aria-hidden="true" className="size-4 text-primary motion-safe:animate-spin" />
                {t("requests.loadingComments")}
            </p> : <>
                {loadedComments.items.length === 0 ? <p className="text-sm text-muted-foreground">{t("requests.noComments")}</p> : <ol aria-label={t("requests.commentsList")} className="space-y-3">
                    {loadedComments.items.map((comment) => <li key={comment.id} className="space-y-1.5 rounded-lg border bg-background p-4">
                        <div className="flex flex-wrap items-baseline justify-between gap-2 text-sm">
                            <span className="font-semibold">{comment.author.displayName}</span>
                            <time dateTime={comment.createdAt} className="text-xs text-muted-foreground">{formatInstantBangkok(comment.createdAt, locale)}</time>
                        </div>
                        <p className="text-sm leading-relaxed whitespace-pre-wrap wrap-anywhere">{comment.body}</p>
                    </li>)}
                </ol>}

                {loadedComments.pagination.totalPages > 1 && <nav aria-label={t("requests.commentPages")} className="flex flex-wrap items-center gap-3 pt-1 text-sm">
                    <ActionButton type="button" size="small" disabled={!loadedComments.pagination.hasPrevious} onClick={() => setCommentPage((value) => Math.max(1, value - 1))}>
                        {t("requests.previousComments")}
                    </ActionButton>
                    <span className="tabular-nums text-muted-foreground">
                        {t("requests.pageTotal", { current: loadedComments.pagination.currentPage, pages: loadedComments.pagination.totalPages, total: loadedComments.pagination.totalCount })}
                    </span>
                    <ActionButton type="button" size="small" disabled={!loadedComments.pagination.hasNext} onClick={() => setCommentPage((value) => value + 1)}>
                        {t("requests.nextComments")}
                    </ActionButton>
                </nav>}
            </>}

            {canPostComment && <form onSubmit={(event) => void handleCommentSubmit(event)} className="space-y-3 border-t pt-4">
                <div className="space-y-1.5">
                    <label htmlFor={commentInputId} className="block text-sm font-medium">{t("requests.addComment")}</label>
                    <textarea
                        ref={commentTextareaRef}
                        id={commentInputId}
                        rows={3}
                        maxLength={MAX_COMMENT_BODY_LENGTH}
                        disabled={submittingComment}
                        value={draftBody}
                        onChange={(event) =>
                        {
                            setDraftBody(event.target.value);
                            if (commentSubmitError)
                            {
                                setCommentSubmitError(null);
                            }
                        }}
                        aria-invalid={Boolean(commentSubmitError)}
                        aria-describedby={commentSubmitError ? `${commentCounterId} ${commentErrorId}` : commentCounterId}
                        placeholder={t("requests.commentPlaceholder")}
                        className="w-full rounded-md border bg-background px-3 py-2 text-sm outline-none transition-colors focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-50 motion-reduce:transition-none"
                    />
                    <div className="flex flex-wrap items-center justify-between gap-2">
                        <p id={commentCounterId} className="text-xs tabular-nums text-muted-foreground">
                            {t("requests.characters", { count: draftBody.trim().length, max: MAX_COMMENT_BODY_LENGTH })}
                        </p>
                        <ActionButton type="submit" variant="primary" disabled={submittingComment}>
                            <Send aria-hidden="true" className="size-4" />
                            {submittingComment ? t("requests.posting") : t("requests.postComment")}
                        </ActionButton>
                    </div>
                </div>
                {commentSubmitError && <div id={commentErrorId} role="alert" className="flex items-start gap-2 rounded-md border border-destructive/60 bg-destructive/5 p-3 text-sm text-destructive">
                    <AlertCircle aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
                    <div>
                        <p>{commentSubmitError.message}</p>
                        {commentSubmitError.requestId && <p className="text-xs text-muted-foreground">{t("requests.requestId", { id: commentSubmitError.requestId })}</p>}
                    </div>
                </div>}
            </form>}
        </section>

        <section aria-label={t("requests.files")} className="space-y-6 border-t pt-6">
            <h2 className="text-lg font-semibold">{t("requests.files")}</h2>

            {canViewWorking && <WorkingAttachmentsUploader
                requestId={detail.id}
                workingRevisionId={workingRevisionId}
                attachments={workingAttachments}
                loading={!currentWorking?.data && !workingListError}
                loadError={workingListError ? (workingListError.requestId ? `${workingListError.message} ${t("requests.requestId", { id: workingListError.requestId })}` : workingListError.message) : ""}
                canEdit={canEditWorking}
                heading={t("requests.workingFiles")}
                onUploaded={handleWorkingUploaded}
                onDeleted={handleWorkingDeleted}
                onReconciled={handleWorkingReconciled}
                onReload={workingListError?.terminal ? undefined : () => setWorkingAttempt((value) => value + 1)}
            />}

            {(!canViewWorking || hasSubmittedRevisions) && <section aria-label={t("requests.submittedEvidence")} className="space-y-3">
                <h3 className="text-base font-semibold">{t("requests.submittedEvidence")}</h3>
                {downloadError && <div role="alert" className="flex items-start gap-2 rounded-md border border-destructive/60 bg-destructive/5 p-3 text-sm text-destructive">
                    <AlertCircle aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
                    <div>
                        <p>{downloadError.message}</p>
                        {downloadError.requestId && <p className="text-xs text-muted-foreground">{t("requests.requestId", { id: downloadError.requestId })}</p>}
                    </div>
                </div>}

                {!hasSubmittedRevisions ? <p className="text-sm text-muted-foreground">{t("requests.noSubmittedFiles")}</p> : revisionsError ? <div role="alert" className="space-y-2 rounded-md border border-destructive/60 bg-destructive/5 p-4 text-sm text-destructive">
                    <p>{revisionsError.message}</p>
                    {revisionsError.requestId && <p className="text-xs text-muted-foreground">{t("requests.requestId", { id: revisionsError.requestId })}</p>}
                    {!revisionsError.terminal && <ActionButton type="button" size="small" onClick={() => setRevisionAttempt((value) => value + 1)}>{t("requests.retryRevisions")}</ActionButton>}
                </div> : !loadedRevisions ? <p role="status" className="flex items-center gap-2 text-sm text-muted-foreground">
                    <LoaderCircle aria-hidden="true" className="size-4 text-primary motion-safe:animate-spin" />
                    {t("requests.loadingSubmittedRevisions")}
                </p> : loadedRevisions.items.length === 0 ? <p className="text-sm text-muted-foreground">{t("requests.noSubmittedFiles")}</p> : <div className="space-y-4">
                    <div className="flex flex-wrap items-end justify-between gap-3">
                        <label className="block space-y-1 text-sm">
                            <span className="font-medium">{t("requests.submittedRevision")}</span>
                            <select
                                aria-label={t("requests.submittedRevision")}
                                value={activeRevisionId ?? ""}
                                onChange={(event) => setSelectedRevisionId(event.target.value)}
                                className="block rounded-md border bg-background px-3 py-1.5 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring"
                            >
                                {loadedRevisions.items.map((revision) => <option key={revision.id} value={revision.id}>
                                    {t("requests.revision", { number: revision.revisionNumber })}
                                </option>)}
                            </select>
                        </label>

                        {loadedRevisions.pagination.totalPages > 1 && <nav aria-label={t("requests.submittedRevisionPages")} className="flex flex-wrap items-center gap-2 text-sm">
                            <ActionButton
                                type="button"
                                size="small"
                                disabled={!loadedRevisions.pagination.hasPrevious}
                                onClick={() =>
                                {
                                    setSelectedRevisionId(null);
                                    setRevisionPage((value) => Math.max(1, value - 1));
                                }}
                            >
                                {t("requests.previousRevisions")}
                            </ActionButton>
                            <span className="tabular-nums text-muted-foreground">
                                {t("requests.revisionPage", { current: loadedRevisions.pagination.currentPage, total: loadedRevisions.pagination.totalPages })}
                            </span>
                            <ActionButton
                                type="button"
                                size="small"
                                disabled={!loadedRevisions.pagination.hasNext}
                                onClick={() =>
                                {
                                    setSelectedRevisionId(null);
                                    setRevisionPage((value) => value + 1);
                                }}
                            >
                                {t("requests.nextRevisions")}
                            </ActionButton>
                        </nav>}
                    </div>

                    {activeRevisionLabel && (submittedListError ? <div role="alert" className="space-y-2 rounded-md border border-destructive/60 bg-destructive/5 p-4 text-sm text-destructive">
                        <p>{submittedListError.message}</p>
                        {submittedListError.requestId && <p className="text-xs text-muted-foreground">{t("requests.requestId", { id: submittedListError.requestId })}</p>}
                        {!submittedListError.terminal && <ActionButton type="button" size="small" onClick={() => setSubmittedAttachmentAttempt((value) => value + 1)}>{t("requests.retryFiles")}</ActionButton>}
                    </div> : !loadedSubmittedAttachments ? <p role="status" className="flex items-center gap-2 text-sm text-muted-foreground">
                        <LoaderCircle aria-hidden="true" className="size-4 text-primary motion-safe:animate-spin" />
                        {t("requests.loadingAttachments")}
                    </p> : <div className="space-y-2">
                        <h4 className="text-sm font-medium text-muted-foreground">{activeRevisionLabel}</h4>
                        {loadedSubmittedAttachments.length === 0 ? <p className="text-sm text-muted-foreground">{t("requests.noFilesForRevision", { revision: activeRevisionLabel })}</p> : <ul aria-label={t("requests.revisionAttachments", { revision: activeRevisionLabel })} className="divide-y rounded-lg border">
                            {loadedSubmittedAttachments.map((attachment) => <li key={attachment.id} className="flex flex-wrap items-center justify-between gap-3 p-3 text-sm">
                                <div className="flex min-w-0 items-center gap-2.5">
                                    <FileText aria-hidden="true" className="size-4 shrink-0 text-muted-foreground" />
                                    <div className="min-w-0">
                                        <p className="truncate font-medium">{attachment.fileName}</p>
                                        <p className="text-xs tabular-nums text-muted-foreground">{formatFileSize(attachment.sizeBytes)} · {attachment.mediaType}</p>
                                    </div>
                                </div>
                                <ActionButton type="button" size="small" disabled={downloadingId === attachment.id} onClick={() => void handleDownload(attachment)}>
                                    <Download aria-hidden="true" className="size-3.5" />
                                    {downloadingId === attachment.id ? t("requests.downloading") : t("requests.download")}
                                </ActionButton>
                            </li>)}
                        </ul>}
                    </div>)}
                </div>}
            </section>}
        </section>
    </div>;
}
