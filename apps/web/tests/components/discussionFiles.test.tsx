import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { renderToString } from "react-dom/server";
import { MemoryRouter, Route, Routes } from "react-router";
import { http, HttpResponse } from "msw";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { MAX_COMMENT_BODY_LENGTH, type AttachmentDTO, type CommentDTO, type IRequestTypeSearchResult, type PublishedRequestType, type RequestDetail, type RevisionMetadata } from "@workflow/contracts";
type Pagination = IRequestTypeSearchResult["pagination"];
import { requestApi } from "../../app/api/requests";
import { ApiFailure } from "../../app/api/errors";
import { beginSession, currentGeneration, endSession } from "../../app/api/tokenStore";
import { SessionProvider } from "../../app/modules/auth/sessionContext";
import { LanguageControl } from "../../app/components/preferences/LanguageControl";
import { PreferencesProvider } from "../../app/modules/preferences/preferencesContext";
import { DiscussionFilesPanel } from "../../app/modules/requests/DiscussionFilesPanel";
import { RequestDetailPage } from "../../app/modules/requests/RequestDetailPage";
import { RequestDetailTabs } from "../../app/modules/requests/RequestDetailTabs";
import DetailRoute from "../../app/routes/requests/detail";
import { server } from "../helpers/server";

const ownerId = "7bb91ef4-5982-405f-8bd5-61b5c3cf410b";
const reviewerId = "8bb91ef4-5982-405f-8bd5-61b5c3cf410b";
const requestId = "9bb91ef4-5982-405f-8bd5-61b5c3cf410b";
const versionId = "abb91ef4-5982-405f-8bd5-61b5c3cf410b";
const workingRevId = "bbb91ef4-5982-405f-8bd5-61b5c3cf410b";
const submittedRevId = "cbb91ef4-5982-405f-8bd5-61b5c3cf410b";

const session = vi.hoisted(() => ({
    generation: 0,
    user: { id: "7bb91ef4-5982-405f-8bd5-61b5c3cf410b", displayName: "Owner User", roles: ["REQUESTER"] as string[] },
}));

vi.mock("../../app/modules/auth/sessionContext", async (importOriginal) =>
{
    const actual = await importOriginal<typeof import("../../app/modules/auth/sessionContext")>();
    return {
        ...actual,
        useSession: () => session,
    };
});

beforeEach(() =>
{
    session.generation = currentGeneration();
    session.user = { id: ownerId, displayName: "Owner User", roles: ["REQUESTER"] };
});

afterEach(() =>
{
    vi.restoreAllMocks();
    endSession();
    session.generation = currentGeneration();
    session.user = { id: ownerId, displayName: "Owner User", roles: ["REQUESTER"] };
});

const definition: PublishedRequestType = {
    id: requestId,
    code: "OPS",
    name: { en: "Operations" },
    versionId,
    versionNumber: 1,
    isEnabled: true,
    supportsLineItems: false,
    monetary: false,
    publishedAt: "2026-11-06T00:00:00Z",
    fields: [],
};

const baseDetail: RequestDetail = {
    id: requestId,
    typeId: requestId,
    typeCode: "OPS",
    title: "Collaboration Request",
    justification: "Need review",
    priority: "MEDIUM",
    status: "DRAFT",
    requestNumber: null,
    requester: { id: ownerId, email: "owner@example.test", displayName: "Owner User", roles: ["REQUESTER"], isActive: true, department: null },
    department: null,
    revisionNumber: null,
    currentCycleId: null,
    createdAt: "2026-11-06T00:00:00Z",
    updatedAt: "2026-11-06T10:00:00Z",
    submittedAt: null,
    version: 1,
    workingRevision: { id: workingRevId, revisionNumber: 1, formDefinitionVersionId: versionId, fields: {}, lineItems: [], amount: null, currency: null, submittedAt: null, submittedBy: null },
    submittedRevision: null,
    currentStageNumber: null,
    currentApprovers: [],
    availableActions: ["EDIT_DRAFT", "SUBMIT"],
};

function makePage(totalCount: number, pageNumber = 1, pageSize = 20): Pagination
{
    const totalPages = totalCount === 0 ? 0 : Math.ceil(totalCount / pageSize);
    return {
        currentPage: pageNumber,
        pageSize,
        totalPages,
        totalCount,
        hasPrevious: pageNumber > 1,
        hasNext: pageNumber < totalPages,
    };
}

function makeComment(index: number, body = `Comment #${index}`, authorName = "Owner User"): CommentDTO
{
    return {
        id: `10000000-0000-4000-8000-${String(index).padStart(12, "0")}`,
        requestId,
        author: { id: ownerId, displayName: authorName },
        body,
        createdAt: `2026-11-06T10:${String(index % 60).padStart(2, "0")}:00Z`,
    };
}

function makeAttachment(index: number, revisionId: string, fileName = `evidence-${index}.pdf`): AttachmentDTO
{
    return {
        id: `20000000-0000-4000-8000-${String(index).padStart(12, "0")}`,
        requestId,
        workingOrSubmittedRevisionId: revisionId,
        fileName,
        mediaType: "application/pdf",
        sizeBytes: 2048 * index,
        uploadedBy: ownerId,
        uploadedAt: "2026-11-06T10:05:00Z",
    };
}

function makeRevisionMeta(revisionNumber: number, id = `30000000-0000-4000-8000-${String(revisionNumber).padStart(12, "0")}`): RevisionMetadata
{
    return {
        id,
        revisionNumber,
        formDefinitionVersionId: versionId,
        submittedAt: `2026-11-06T09:${String(revisionNumber % 60).padStart(2, "0")}:00Z`,
        submittedBy: ownerId,
        cycleId: `40000000-0000-4000-8000-${String(revisionNumber).padStart(12, "0")}`,
    };
}

function renderTabs(detail: RequestDetail = baseDetail, initialUrl = `/requests/${requestId}`)
{
    return render(
        <MemoryRouter initialEntries={[initialUrl]}>
            <Routes>
                <Route path="/requests/:id" element={<RequestDetailTabs detail={detail} definition={definition} />} />
            </Routes>
        </MemoryRouter>,
    );
}

test("CMT-UI-01 selects Discussion / Files via click and keyboard, renders chronological plain-text comments and discussion-only notice", async () =>
{
    vi.stubEnv("VITE_API_BASE_URL", "http://localhost/api");
    const comments: CommentDTO[] = [
        makeComment(1, "First <script>alert('xss')</script> comment", "Owner User"),
        makeComment(2, "Second reply from reviewer", "Reviewer User"),
    ];
    server.use(
        http.get(`http://localhost/api/v1/requests/${requestId}/comments`, () =>
            HttpResponse.json(comments, { headers: { "X-Pagination": JSON.stringify(makePage(2)) } })),
        http.get(`http://localhost/api/v1/requests/${requestId}/attachments`, () =>
            HttpResponse.json([], { headers: { "X-Pagination": JSON.stringify(makePage(0)) } })),
        http.get(`http://localhost/api/v1/requests/${requestId}/approvers`, () => HttpResponse.json([])),
    );

    const user = userEvent.setup();
    const { container } = renderTabs();

    const overviewTab = screen.getByRole("tab", { name: "Overview" });
    overviewTab.focus();
    fireEvent.keyDown(overviewTab, { key: "ArrowRight" });
    expect(screen.getByRole("tab", { name: "Approval" })).toHaveFocus();
    fireEvent.keyDown(screen.getByRole("tab", { name: "Approval" }), { key: "End" });
    const discussionTab = screen.getByRole("tab", { name: "Discussion / Files" });
    expect(discussionTab).toHaveFocus();
    await user.click(discussionTab);

    expect(await screen.findByText(/business discussion only and do not record formal approval decisions/i)).toBeVisible();
    expect(screen.getByText("First <script>alert('xss')</script> comment")).toBeVisible();
    expect(screen.getByText("Second reply from reviewer")).toBeVisible();
    expect(container.querySelector("script")).toBeNull();
    const items = screen.getByRole("list", { name: "Comments list" }).querySelectorAll("li");
    expect(items).toHaveLength(2);
    expect(items[0]).toHaveTextContent("Owner User");
    expect(items[1]).toHaveTextContent("Reviewer User");
});

test("CMT-UI-02 posts a comment with pending disabled state, clears textarea, and renders no approval actions", async () =>
{
    vi.stubEnv("VITE_API_BASE_URL", "http://localhost/api");
    const created = makeComment(1, "Clarified invoice date");
    let release!: (value: CommentDTO) => void;
    vi.spyOn(requestApi, "listComments").mockResolvedValue({ items: [], pagination: makePage(0) });
    vi.spyOn(requestApi, "listAttachments").mockResolvedValue({ items: [], pagination: makePage(0) });
    vi.spyOn(requestApi, "createComment").mockImplementation(() => new Promise((resolve) =>
    {
        release = resolve;
    }));

    const user = userEvent.setup();
    renderTabs(baseDetail, `/requests/${requestId}?tab=discussion`);

    const textarea = await screen.findByLabelText("Add a comment");
    await user.type(textarea, "  Clarified invoice date  ");
    await user.click(screen.getByRole("button", { name: "Post comment" }));

    expect(textarea).toBeDisabled();
    expect(screen.getByRole("button", { name: "Posting…" })).toBeDisabled();
    expect(requestApi.createComment).toHaveBeenCalledWith(requestId, { body: "Clarified invoice date" }, expect.any(AbortSignal), currentGeneration());

    await act(async () => release(created));
    expect(await screen.findByText("Clarified invoice date")).toBeVisible();
    expect(textarea).toHaveValue("");
    expect(textarea).toBeEnabled();
    expect(screen.queryByRole("button", { name: /Approve|Reject|Return/i })).not.toBeInTheDocument();
});

test("CMT-UI-03 paginates comments across pages using X-Pagination", async () =>
{
    vi.stubEnv("VITE_API_BASE_URL", "http://localhost/api");
    const page1 = Array.from({ length: 20 }, (_, i) => makeComment(i + 1));
    const page2 = Array.from({ length: 5 }, (_, i) => makeComment(21 + i));

    server.use(
        http.get(`http://localhost/api/v1/requests/${requestId}/comments`, ({ request }) =>
        {
            const pageNumber = Number(new URL(request.url).searchParams.get("pageNumber") ?? "1");
            const items = pageNumber === 2 ? page2 : page1;
            return HttpResponse.json(items, { headers: { "X-Pagination": JSON.stringify(makePage(25, pageNumber, 20)) } });
        }),
        http.get(`http://localhost/api/v1/requests/${requestId}/attachments`, () =>
            HttpResponse.json([], { headers: { "X-Pagination": JSON.stringify(makePage(0)) } })),
    );

    const user = userEvent.setup();
    renderTabs(baseDetail, `/requests/${requestId}?tab=discussion`);

    expect(await screen.findByText("Comment #1")).toBeVisible();
    expect(screen.getByText("Page 1 of 2 (25 total)")).toBeVisible();
    expect(screen.getByRole("button", { name: "Previous comments" })).toBeDisabled();

    await user.click(screen.getByRole("button", { name: "Next comments" }));
    expect(await screen.findByText("Comment #21")).toBeVisible();
    expect(screen.queryByText("Comment #1")).not.toBeInTheDocument();
    expect(screen.getByText("Page 2 of 2 (25 total)")).toBeVisible();

    await user.click(screen.getByRole("button", { name: "Previous comments" }));
    expect(await screen.findByText("Comment #1")).toBeVisible();
});

test.each([
    [503, "SERVICE_UNAVAILABLE", "The service is temporarily unavailable. Try again."],
    [422, "VALIDATION_ERROR", "Comment exceeds limit"],
])("CMT-UI-04 preserves unsent comment text and shows accessible alert when submit returns %i", async (status, code, expectedText) =>
{
    vi.spyOn(requestApi, "listComments").mockResolvedValue({ items: [], pagination: makePage(0) });
    vi.spyOn(requestApi, "listAttachments").mockResolvedValue({ items: [], pagination: makePage(0) });
    vi.spyOn(requestApi, "createComment").mockRejectedValueOnce(new ApiFailure({
        kind: "http",
        status,
        code,
        message: expectedText,
        requestId: "req-err-1",
    }));

    const user = userEvent.setup();
    renderTabs(baseDetail, `/requests/${requestId}?tab=discussion`);

    const textarea = await screen.findByLabelText("Add a comment");
    await user.type(textarea, "Unsent message preserved");
    await user.click(screen.getByRole("button", { name: "Post comment" }));

    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent(status === 422 ? "Check the highlighted fields and try again." : expectedText);
    expect(alert).toHaveTextContent("req-err-1");
    expect(textarea).toHaveValue("Unsent message preserved");
    expect(screen.queryByText("Unsent message preserved", { selector: "p" })).not.toBeInTheDocument();
});

test("CMT-UI-05 aborts in-flight comment fetch and clears comments when session generation increments", async () =>
{
    const pending: { signal: AbortSignal | undefined; resolve: (value: { items: CommentDTO[]; pagination: Pagination }) => void }[] = [];
    vi.spyOn(requestApi, "listComments").mockImplementation((_id, _query, signal) => new Promise((resolve) =>
    {
        pending.push({ signal, resolve });
    }));
    vi.spyOn(requestApi, "listAttachments").mockResolvedValue({ items: [], pagination: makePage(0) });

    const view = render(
        <MemoryRouter initialEntries={[`/requests/${requestId}?tab=discussion`]}>
            <Routes>
                <Route path="/requests/:id" element={<RequestDetailTabs detail={baseDetail} definition={definition} />} />
            </Routes>
        </MemoryRouter>,
    );

    await waitFor(() => expect(pending).toHaveLength(1));
    await act(async () => pending[0]!.resolve({ items: [makeComment(1, "User A secret comment")], pagination: makePage(1) }));
    expect(await screen.findByText("User A secret comment")).toBeVisible();

    session.generation = 1;
    session.user = { id: reviewerId, displayName: "User B", roles: ["REVIEWER"] };
    view.rerender(
        <MemoryRouter initialEntries={[`/requests/${requestId}?tab=discussion`]}>
            <Routes>
                <Route path="/requests/:id" element={<RequestDetailTabs detail={baseDetail} definition={definition} />} />
            </Routes>
        </MemoryRouter>,
    );

    expect(screen.queryByText("User A secret comment")).not.toBeInTheDocument();
    await waitFor(() => expect(pending).toHaveLength(2));

    session.generation = 2;
    session.user = { id: ownerId, displayName: "User C", roles: ["REQUESTER"] };
    view.rerender(
        <MemoryRouter initialEntries={[`/requests/${requestId}?tab=discussion`]}>
            <Routes>
                <Route path="/requests/:id" element={<RequestDetailTabs detail={baseDetail} definition={definition} />} />
            </Routes>
        </MemoryRouter>,
    );

    expect(pending[1]!.signal?.aborted).toBe(true);
    await waitFor(() => expect(pending).toHaveLength(3));
    await act(async () => pending[1]!.resolve({ items: [makeComment(2, "Stale User B comment")], pagination: makePage(1) }));
    expect(screen.queryByText("Stale User B comment")).not.toBeInTheDocument();
    await act(async () => pending[2]!.resolve({ items: [makeComment(3, "Fresh User C comment")], pagination: makePage(1) }));
    expect(await screen.findByText("Fresh User C comment")).toBeVisible();
});

test("ATT-UI-09 deletes working attachment on DRAFT/RETURNED and removes row on 204", async () =>
{
    const workingFile = makeAttachment(1, workingRevId, "working-quote.pdf");
    vi.spyOn(requestApi, "listComments").mockResolvedValue({ items: [], pagination: makePage(0) });
    vi.spyOn(requestApi, "listAttachments").mockResolvedValue({ items: [workingFile], pagination: makePage(1) });
    vi.spyOn(requestApi, "deleteAttachment").mockResolvedValue(undefined);

    const user = userEvent.setup();
    renderTabs({ ...baseDetail, status: "RETURNED" }, `/requests/${requestId}?tab=discussion`);

    expect(await screen.findByText("working-quote.pdf")).toBeVisible();
    await user.click(screen.getByRole("button", { name: "Delete working-quote.pdf" }));

    await waitFor(() => expect(requestApi.deleteAttachment).toHaveBeenCalledWith(requestId, workingFile.id, expect.any(AbortSignal), currentGeneration()));
    await waitFor(() => expect(screen.queryByText("working-quote.pdf")).not.toBeInTheDocument());
});

test("ATT-UI-10 separates editable working files from read-only submitted evidence and hides edit controls for reviewers", async () =>
{
    const workingFile = makeAttachment(1, workingRevId, "new-working.pdf");
    const submittedFile = makeAttachment(2, submittedRevId, "prior-cycle-evidence.pdf");
    vi.spyOn(requestApi, "listComments").mockResolvedValue({ items: [], pagination: makePage(0) });
    vi.spyOn(requestApi, "revisions").mockResolvedValue({
        items: [makeRevisionMeta(1, submittedRevId)],
        pagination: makePage(1),
    });
    vi.spyOn(requestApi, "listAttachments").mockImplementation(async (_id, query) =>
    {
        if (query?.revisionId === workingRevId)
        {
            return { items: [workingFile], pagination: makePage(1) };
        }
        return { items: [submittedFile], pagination: makePage(1) };
    });

    const returnedDetail: RequestDetail = {
        ...baseDetail,
        status: "RETURNED",
        revisionNumber: 1,
        workingRevision: { ...baseDetail.workingRevision!, revisionNumber: 2 },
        submittedRevision: { id: submittedRevId, revisionNumber: 1, formDefinitionVersionId: versionId, fields: {}, lineItems: [], amount: null, currency: null, submittedAt: "2026-11-06T09:00:00Z", submittedBy: ownerId },
        availableActions: ["EDIT_DRAFT", "RESUBMIT"],
    };

    const view = renderTabs(returnedDetail, `/requests/${requestId}?tab=discussion`);
    expect(await screen.findByText("new-working.pdf")).toBeVisible();
    expect(await screen.findByText("prior-cycle-evidence.pdf")).toBeVisible();
    expect(screen.getByLabelText("Attach supporting file")).toBeVisible();
    expect(screen.getByRole("button", { name: "Delete new-working.pdf" })).toBeVisible();
    expect(screen.queryByRole("button", { name: "Delete prior-cycle-evidence.pdf" })).not.toBeInTheDocument();

    session.user = { id: reviewerId, displayName: "Reviewer", roles: ["REVIEWER"] };
    const pendingDetail: RequestDetail = {
        ...returnedDetail,
        status: "PENDING",
        workingRevision: null,
        availableActions: [],
    };
    view.rerender(
        <MemoryRouter initialEntries={[`/requests/${requestId}?tab=discussion`]}>
            <Routes>
                <Route path="/requests/:id" element={<RequestDetailTabs detail={pendingDetail} definition={definition} />} />
            </Routes>
        </MemoryRouter>,
    );

    expect(await screen.findByText("prior-cycle-evidence.pdf")).toBeVisible();
    expect(screen.queryByLabelText("Attach supporting file")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Delete/i })).not.toBeInTheDocument();
    expect(screen.getAllByRole("button", { name: "Download" }).length).toBeGreaterThanOrEqual(1);
});

test("ATT-UI-11 downloads binary Blob with Bearer auth, parses RFC 5987 filename, revokes ObjectURL, and renders no direct storage URL", async () =>
{
    vi.stubEnv("VITE_API_BASE_URL", "http://localhost/api");
    beginSession("secret-jwt-token");
    session.generation = currentGeneration();

    const submittedFile = makeAttachment(1, submittedRevId, "fallback.pdf");
    let capturedAuth: string | null = null;
    server.use(
        http.get(`http://localhost/api/v1/requests/${requestId}/comments`, () =>
            HttpResponse.json([], { headers: { "X-Pagination": JSON.stringify(makePage(0)) } })),
        http.get(`http://localhost/api/v1/requests/${requestId}/revisions`, () =>
            HttpResponse.json([makeRevisionMeta(1, submittedRevId)], { headers: { "X-Pagination": JSON.stringify(makePage(1)) } })),
        http.get(`http://localhost/api/v1/requests/${requestId}/attachments`, () =>
            HttpResponse.json([submittedFile], { headers: { "X-Pagination": JSON.stringify(makePage(1)) } })),
        http.get(`http://localhost/api/v1/attachments/${submittedFile.id}/download`, ({ request }) =>
        {
            capturedAuth = request.headers.get("authorization");
            return new HttpResponse(new Uint8Array([37, 80, 68, 70, 45]), {
                status: 200,
                headers: {
                    "Content-Type": "application/pdf",
                    "Content-Disposition": "attachment; filename=\"fallback.pdf\"; filename*=UTF-8''invoice%202026.pdf",
                },
            });
        }),
    );

    const createObjectUrl = vi.spyOn(URL, "createObjectURL").mockReturnValue("blob:http://localhost/temp-file");
    const revokeObjectUrl = vi.spyOn(URL, "revokeObjectURL").mockImplementation(() => undefined);
    let downloadedName = "";
    let downloadedHref = "";
    const anchorClick = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function (this: HTMLAnchorElement)
    {
        downloadedName = this.download;
        downloadedHref = this.href;
    });

    const pendingDetail: RequestDetail = {
        ...baseDetail,
        status: "PENDING",
        workingRevision: null,
        submittedRevision: { id: submittedRevId, revisionNumber: 1, formDefinitionVersionId: versionId, fields: {}, lineItems: [], amount: null, currency: null, submittedAt: "2026-11-06T09:00:00Z", submittedBy: ownerId },
        availableActions: [],
    };

    const user = userEvent.setup();
    const { container } = renderTabs(pendingDetail, `/requests/${requestId}?tab=discussion`);

    expect(await screen.findByText("fallback.pdf")).toBeVisible();
    expect(container.innerHTML).not.toContain("storage.googleapis.com");
    expect(container.innerHTML).not.toContain("secret-jwt-token");

    await user.click(screen.getByRole("button", { name: "Download" }));

    await waitFor(() => expect(anchorClick).toHaveBeenCalledTimes(1));
    expect(capturedAuth).toBe("Bearer secret-jwt-token");
    expect(createObjectUrl).toHaveBeenCalledTimes(1);
    expect(downloadedHref).toBe("blob:http://localhost/temp-file");
    expect(downloadedName).toBe("invoice 2026.pdf");
    expect(revokeObjectUrl).toHaveBeenCalledWith("blob:http://localhost/temp-file");
});

test("ATT-UI-14 public SSR render for /requests/:id contains no private comments, attachment metadata, or file bytes", () =>
{
    const listCommentsSpy = vi.spyOn(requestApi, "listComments");
    const listAttachmentsSpy = vi.spyOn(requestApi, "listAttachments");

    const html = renderToString(
        <MemoryRouter initialEntries={[`/requests/${requestId}?tab=discussion`]}>
            <SessionProvider>
                <Routes>
                    <Route path="/requests/:id" element={<DetailRoute />} />
                    <Route path="/requests/:id/fallback" element={<RequestDetailPage />} />
                </Routes>
            </SessionProvider>
        </MemoryRouter>,
    );

    expect(listCommentsSpy).not.toHaveBeenCalled();
    expect(listAttachmentsSpy).not.toHaveBeenCalled();
    expect(html).not.toContain("Comment #");
    expect(html).not.toContain("evidence-");
    expect(html).not.toContain("working-quote.pdf");
});

test("ATT-UI-21 reaches all historical revisions and files beyond 100 total attachments via revision pagination", async () =>
{
    const revPage1 = Array.from({ length: 20 }, (_, i) => makeRevisionMeta(25 - i));
    const revPage2 = Array.from({ length: 5 }, (_, i) => makeRevisionMeta(5 - i));
    const rev1Id = revPage2[4]!.id;
    const rev25Id = revPage1[0]!.id;

    vi.spyOn(requestApi, "listComments").mockResolvedValue({ items: [], pagination: makePage(0) });
    vi.spyOn(requestApi, "revisions").mockImplementation(async (_id, page) =>
        page === 2
            ? { items: revPage2, pagination: makePage(25, 2, 20) }
            : { items: revPage1, pagination: makePage(25, 1, 20) });
    vi.spyOn(requestApi, "listAttachments").mockImplementation(async (_id, query) =>
    {
        if (query?.revisionId === rev1Id)
        {
            return { items: [makeAttachment(101, rev1Id, "oldest-rev1-evidence.pdf")], pagination: makePage(1) };
        }
        return { items: [makeAttachment(1, query?.revisionId ?? rev25Id, "latest-rev25-evidence.pdf")], pagination: makePage(1) };
    });

    const user = userEvent.setup();
    const pendingDetail: RequestDetail = {
        ...baseDetail,
        status: "PENDING",
        revisionNumber: 25,
        workingRevision: null,
        submittedRevision: { id: rev25Id, revisionNumber: 25, formDefinitionVersionId: versionId, fields: {}, lineItems: [], amount: null, currency: null, submittedAt: "2026-11-06T09:25:00Z", submittedBy: ownerId },
        availableActions: [],
    };

    renderTabs(pendingDetail, `/requests/${requestId}?tab=discussion`);
    expect(await screen.findByText("latest-rev25-evidence.pdf")).toBeVisible();
    expect(screen.getByText("Revision page 1 of 2")).toBeVisible();

    await user.click(screen.getByRole("button", { name: "Next revisions" }));
    expect(await screen.findByText("Revision page 2 of 2")).toBeVisible();

    await user.selectOptions(screen.getByLabelText("Submitted revision"), rev1Id);
    expect(await screen.findByText("oldest-rev1-evidence.pdf")).toBeVisible();
    expect(screen.getByRole("heading", { name: "Revision 1" })).toBeVisible();
});

test("ATT-UI-22 loads working files independently of submitted history using working revisionId filter", async () =>
{
    const workingFile = makeAttachment(1, workingRevId, "independent-working.pdf");
    const submittedFile = makeAttachment(2, submittedRevId, "historical-evidence.pdf");

    vi.spyOn(requestApi, "listComments").mockResolvedValue({ items: [], pagination: makePage(0) });
    vi.spyOn(requestApi, "revisions").mockResolvedValue({ items: [makeRevisionMeta(11, submittedRevId)], pagination: makePage(1) });
    const listAttachmentsSpy = vi.spyOn(requestApi, "listAttachments").mockImplementation(async (_id, query) =>
    {
        if (query?.revisionId === workingRevId)
        {
            return { items: [workingFile], pagination: makePage(1) };
        }
        return { items: [submittedFile], pagination: makePage(1) };
    });

    const returnedDetail: RequestDetail = {
        ...baseDetail,
        status: "RETURNED",
        revisionNumber: 11,
        workingRevision: { ...baseDetail.workingRevision!, revisionNumber: 12 },
        submittedRevision: { id: submittedRevId, revisionNumber: 11, formDefinitionVersionId: versionId, fields: {}, lineItems: [], amount: null, currency: null, submittedAt: "2026-11-06T09:11:00Z", submittedBy: ownerId },
        availableActions: ["EDIT_DRAFT", "RESUBMIT"],
    };

    renderTabs(returnedDetail, `/requests/${requestId}?tab=discussion`);
    expect(await screen.findByText("independent-working.pdf")).toBeVisible();
    expect(await screen.findByText("historical-evidence.pdf")).toBeVisible();
    expect(listAttachmentsSpy).toHaveBeenCalledWith(requestId, { revisionId: workingRevId, pageNumber: 1, pageSize: 100 }, expect.any(AbortSignal), currentGeneration());
    expect(listAttachmentsSpy).toHaveBeenCalledWith(requestId, { revisionId: submittedRevId, pageNumber: 1, pageSize: 100 }, expect.any(AbortSignal), currentGeneration());
});

test("ATT-UI-23 and ATT-UI-24 preserve authoritative revision numbers for empty revisions and older revisions", async () =>
{
    const rev1 = makeRevisionMeta(1);
    const rev2 = makeRevisionMeta(2);
    const rev5 = makeRevisionMeta(5, submittedRevId);

    vi.spyOn(requestApi, "listComments").mockResolvedValue({ items: [], pagination: makePage(0) });
    vi.spyOn(requestApi, "revisions").mockResolvedValue({ items: [rev5, rev2, rev1], pagination: makePage(3) });
    vi.spyOn(requestApi, "listAttachments").mockImplementation(async (_id, query) =>
    {
        if (query?.revisionId === rev2.id)
        {
            return { items: [makeAttachment(2, rev2.id, "rev2-quote.pdf")], pagination: makePage(1) };
        }
        return { items: [], pagination: makePage(0) };
    });

    const user = userEvent.setup();
    const pendingDetail: RequestDetail = {
        ...baseDetail,
        status: "PENDING",
        revisionNumber: 5,
        workingRevision: null,
        submittedRevision: { id: submittedRevId, revisionNumber: 5, formDefinitionVersionId: versionId, fields: {}, lineItems: [], amount: null, currency: null, submittedAt: "2026-11-06T09:05:00Z", submittedBy: ownerId },
        availableActions: [],
    };

    renderTabs(pendingDetail, `/requests/${requestId}?tab=discussion`);
    expect(await screen.findByText("No files attached to Revision 5.")).toBeVisible();

    await user.selectOptions(screen.getByLabelText("Submitted revision"), rev2.id);
    expect(await screen.findByText("rev2-quote.pdf")).toBeVisible();
    expect(screen.getByRole("heading", { name: "Revision 2" })).toBeVisible();

    await user.selectOptions(screen.getByLabelText("Submitted revision"), rev1.id);
    expect(await screen.findByText("No files attached to Revision 1.")).toBeVisible();
});

test("ATT-UI-25 isolates historical metadata or attachment errors and allows retry without disabling working uploads", async () =>
{
    const workingFile = makeAttachment(1, workingRevId, "working-still-ok.pdf");
    vi.spyOn(requestApi, "listComments").mockResolvedValue({ items: [], pagination: makePage(0) });
    vi.spyOn(requestApi, "revisions")
        .mockRejectedValueOnce(new ApiFailure({ kind: "http", status: 503, code: "SERVICE_UNAVAILABLE", message: "History temporarily unavailable" }))
        .mockResolvedValueOnce({ items: [makeRevisionMeta(1, submittedRevId)], pagination: makePage(1) });
    vi.spyOn(requestApi, "listAttachments").mockImplementation(async (_id, query) =>
    {
        if (query?.revisionId === workingRevId)
        {
            return { items: [workingFile], pagination: makePage(1) };
        }
        return { items: [makeAttachment(2, submittedRevId, "recovered-submitted.pdf")], pagination: makePage(1) };
    });

    const user = userEvent.setup();
    const returnedDetail: RequestDetail = {
        ...baseDetail,
        status: "RETURNED",
        revisionNumber: 1,
        workingRevision: { ...baseDetail.workingRevision!, revisionNumber: 2 },
        submittedRevision: { id: submittedRevId, revisionNumber: 1, formDefinitionVersionId: versionId, fields: {}, lineItems: [], amount: null, currency: null, submittedAt: "2026-11-06T09:00:00Z", submittedBy: ownerId },
        availableActions: ["EDIT_DRAFT", "RESUBMIT"],
    };

    renderTabs(returnedDetail, `/requests/${requestId}?tab=discussion`);
    expect(await screen.findByText("working-still-ok.pdf")).toBeVisible();
    expect(screen.getByLabelText("Attach supporting file")).toBeEnabled();
    expect(await screen.findByText("The service is temporarily unavailable. Try again.")).toBeVisible();

    await user.click(screen.getByRole("button", { name: "Retry revisions" }));
    expect(await screen.findByText("recovered-submitted.pdf")).toBeVisible();
});

test("ATT-UI-26 and ATT-UI-27 prevent stale historical or working attachments from rendering across session or revision changes", async () =>
{
    const newWorkingRevId = "dbb91ef4-5982-405f-8bd5-61b5c3cf410b";
    let resolveStaleWorking!: (value: { items: AttachmentDTO[]; pagination: Pagination }) => void;
    vi.spyOn(requestApi, "listComments").mockResolvedValue({ items: [], pagination: makePage(0) });
    vi.spyOn(requestApi, "revisions").mockResolvedValue({ items: [makeRevisionMeta(1, submittedRevId)], pagination: makePage(1) });
    vi.spyOn(requestApi, "listAttachments").mockImplementation((_id, query) =>
    {
        if (query?.revisionId === workingRevId)
        {
            return new Promise((resolve) =>
            {
                resolveStaleWorking = resolve;
            });
        }
        if (query?.revisionId === newWorkingRevId)
        {
            return Promise.resolve({ items: [makeAttachment(3, newWorkingRevId, "fresh-working.pdf")], pagination: makePage(1) });
        }
        return Promise.resolve({ items: [makeAttachment(2, submittedRevId, "submitted-only.pdf")], pagination: makePage(1) });
    });

    const returnedDetail: RequestDetail = {
        ...baseDetail,
        status: "RETURNED",
        revisionNumber: 1,
        workingRevision: { ...baseDetail.workingRevision!, revisionNumber: 2 },
        submittedRevision: { id: submittedRevId, revisionNumber: 1, formDefinitionVersionId: versionId, fields: {}, lineItems: [], amount: null, currency: null, submittedAt: "2026-11-06T09:00:00Z", submittedBy: ownerId },
        availableActions: ["EDIT_DRAFT", "RESUBMIT"],
    };

    const view = renderTabs(returnedDetail, `/requests/${requestId}?tab=discussion`);
    await waitFor(() => expect(resolveStaleWorking).toBeDefined());

    const nextReturnedDetail: RequestDetail = {
        ...returnedDetail,
        workingRevision: { ...returnedDetail.workingRevision!, id: newWorkingRevId, revisionNumber: 3 },
    };
    view.rerender(
        <MemoryRouter initialEntries={[`/requests/${requestId}?tab=discussion`]}>
            <Routes>
                <Route path="/requests/:id" element={<RequestDetailTabs detail={nextReturnedDetail} definition={definition} />} />
            </Routes>
        </MemoryRouter>,
    );

    expect(await screen.findByText("fresh-working.pdf")).toBeVisible();
    await act(async () => resolveStaleWorking({ items: [makeAttachment(1, workingRevId, "stale-working.pdf")], pagination: makePage(1) }));
    expect(screen.queryByText("stale-working.pdf")).not.toBeInTheDocument();

    session.generation = 9;
    session.user = { id: reviewerId, displayName: "Reviewer", roles: ["REVIEWER"] };
    const pendingDetail: RequestDetail = {
        ...nextReturnedDetail,
        status: "PENDING",
        workingRevision: null,
        availableActions: [],
    };
    view.rerender(
        <MemoryRouter initialEntries={[`/requests/${requestId}?tab=discussion`]}>
            <Routes>
                <Route path="/requests/:id" element={<RequestDetailTabs detail={pendingDetail} definition={definition} />} />
            </Routes>
        </MemoryRouter>,
    );
    expect(screen.queryByText("fresh-working.pdf")).not.toBeInTheDocument();
    expect(await screen.findByText("submitted-only.pdf")).toBeVisible();
});

test("ATT-UI-28 shows download-only controls when current reviewer browses submitted evidence", async () =>
{
    session.user = { id: reviewerId, displayName: "Reviewer", roles: ["REVIEWER"] };
    vi.spyOn(requestApi, "listComments").mockResolvedValue({ items: [], pagination: makePage(0) });
    vi.spyOn(requestApi, "revisions").mockResolvedValue({ items: [makeRevisionMeta(1, submittedRevId)], pagination: makePage(1) });
    vi.spyOn(requestApi, "listAttachments").mockResolvedValue({
        items: [makeAttachment(1, submittedRevId, "reviewer-evidence.pdf")],
        pagination: makePage(1),
    });

    const pendingDetail: RequestDetail = {
        ...baseDetail,
        status: "PENDING",
        revisionNumber: 1,
        workingRevision: null,
        submittedRevision: { id: submittedRevId, revisionNumber: 1, formDefinitionVersionId: versionId, fields: {}, lineItems: [], amount: null, currency: null, submittedAt: "2026-11-06T09:00:00Z", submittedBy: ownerId },
        availableActions: [],
    };

    renderTabs(pendingDetail, `/requests/${requestId}?tab=discussion`);
    expect(await screen.findByText("reviewer-evidence.pdf")).toBeVisible();
    expect(screen.getByRole("button", { name: "Download" })).toBeEnabled();
    expect(screen.queryByLabelText("Attach supporting file")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Delete/i })).not.toBeInTheDocument();
});

test("CMT-UI-06 hides comment compose controls for read-only owner without REQUESTER role while keeping comments visible", async () =>
{
    session.user = { id: ownerId, displayName: "Read-Only Owner", roles: ["REVIEWER"] };
    vi.spyOn(requestApi, "listComments").mockResolvedValue({
        items: [makeComment(1, "Existing discussion comment")],
        pagination: makePage(1),
    });
    vi.spyOn(requestApi, "listAttachments").mockResolvedValue({ items: [], pagination: makePage(0) });

    renderTabs(baseDetail, `/requests/${requestId}?tab=discussion`);
    expect(await screen.findByText("Existing discussion comment")).toBeVisible();
    expect(screen.queryByLabelText("Add a comment")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Post comment" })).not.toBeInTheDocument();
});

test("CMT-UI-07 allows authorized non-owner reviewer on PENDING request to see and use comment form", async () =>
{
    session.user = { id: reviewerId, displayName: "Reviewer", roles: ["REVIEWER"] };
    vi.spyOn(requestApi, "listComments").mockResolvedValue({
        items: [makeComment(1, "Requester note")],
        pagination: makePage(1),
    });
    vi.spyOn(requestApi, "revisions").mockResolvedValue({ items: [makeRevisionMeta(1, submittedRevId)], pagination: makePage(1) });
    vi.spyOn(requestApi, "listAttachments").mockResolvedValue({ items: [], pagination: makePage(0) });
    const createSpy = vi.spyOn(requestApi, "createComment").mockResolvedValue(makeComment(2, "Reviewer question", "Reviewer"));

    const pendingDetail: RequestDetail = {
        ...baseDetail,
        status: "PENDING",
        revisionNumber: 1,
        workingRevision: null,
        submittedRevision: { id: submittedRevId, revisionNumber: 1, formDefinitionVersionId: versionId, fields: {}, lineItems: [], amount: null, currency: null, submittedAt: "2026-11-06T09:00:00Z", submittedBy: ownerId },
        availableActions: [],
    };

    const user = userEvent.setup();
    renderTabs(pendingDetail, `/requests/${requestId}?tab=discussion`);
    const textarea = await screen.findByLabelText("Add a comment");
    await user.type(textarea, "Reviewer question");
    await user.click(screen.getByRole("button", { name: "Post comment" }));

    await waitFor(() => expect(createSpy).toHaveBeenCalledTimes(1));
    expect(await screen.findByText("Reviewer question")).toBeVisible();
});

test("CMT-UI-08 removes comment compose controls immediately when account or role changes", async () =>
{
    vi.spyOn(requestApi, "listComments").mockResolvedValue({
        items: [makeComment(1, "Visible comment")],
        pagination: makePage(1),
    });
    vi.spyOn(requestApi, "listAttachments").mockResolvedValue({ items: [], pagination: makePage(0) });

    const view = renderTabs(baseDetail, `/requests/${requestId}?tab=discussion`);
    expect(await screen.findByLabelText("Add a comment")).toBeVisible();

    session.generation = 5;
    session.user = { id: ownerId, displayName: "Owner Without Requester", roles: ["REVIEWER"] };
    view.rerender(
        <MemoryRouter initialEntries={[`/requests/${requestId}?tab=discussion`]}>
            <Routes>
                <Route path="/requests/:id" element={<RequestDetailTabs detail={baseDetail} definition={definition} />} />
            </Routes>
        </MemoryRouter>,
    );

    expect(screen.queryByLabelText("Add a comment")).not.toBeInTheDocument();
    expect(await screen.findByText("Visible comment")).toBeVisible();
    expect(screen.queryByLabelText("Add a comment")).not.toBeInTheDocument();
});

test("ATT-UI-RO-01 read-only owner without REQUESTER role sees working attachments with download controls and no mutation controls", async () =>
{
    session.user = { id: ownerId, displayName: "Read-Only Owner", roles: ["REVIEWER"] };
    const workingFile = makeAttachment(1, workingRevId, "ro-working-file.pdf");
    const submittedFile = makeAttachment(2, submittedRevId, "ro-submitted-file.pdf");

    vi.spyOn(requestApi, "listComments").mockResolvedValue({ items: [], pagination: makePage(0) });
    vi.spyOn(requestApi, "revisions").mockResolvedValue({ items: [makeRevisionMeta(1, submittedRevId)], pagination: makePage(1) });
    const listSpy = vi.spyOn(requestApi, "listAttachments").mockImplementation(async (_id, query) =>
    {
        if (query?.revisionId === workingRevId)
        {
            return { items: [workingFile], pagination: makePage(1) };
        }
        return { items: [submittedFile], pagination: makePage(1) };
    });

    // DRAFT request: working files visible read-only, no submitted section noise.
    const view = renderTabs(baseDetail, `/requests/${requestId}?tab=discussion`);
    expect(await screen.findByText("ro-working-file.pdf")).toBeVisible();
    expect(screen.getByRole("button", { name: "Download" })).toBeEnabled();
    expect(screen.queryByLabelText("Attach supporting file")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Delete/i })).not.toBeInTheDocument();
    expect(screen.queryByRole("region", { name: "Submitted Revision Evidence" })).not.toBeInTheDocument();
    expect(listSpy).toHaveBeenCalledWith(requestId, { revisionId: workingRevId, pageNumber: 1, pageSize: 100 }, expect.any(AbortSignal), currentGeneration());

    // RETURNED request: both working files (read-only) and submitted evidence (read-only) visible.
    const returnedDetail: RequestDetail = {
        ...baseDetail,
        status: "RETURNED",
        revisionNumber: 1,
        workingRevision: { ...baseDetail.workingRevision!, revisionNumber: 2 },
        submittedRevision: { id: submittedRevId, revisionNumber: 1, formDefinitionVersionId: versionId, fields: {}, lineItems: [], amount: null, currency: null, submittedAt: "2026-11-06T09:00:00Z", submittedBy: ownerId },
        availableActions: [],
    };
    view.rerender(
        <MemoryRouter initialEntries={[`/requests/${requestId}?tab=discussion`]}>
            <Routes>
                <Route path="/requests/:id" element={<RequestDetailTabs detail={returnedDetail} definition={definition} />} />
            </Routes>
        </MemoryRouter>,
    );

    expect(await screen.findByText("ro-working-file.pdf")).toBeVisible();
    expect(await screen.findByText("ro-submitted-file.pdf")).toBeVisible();
    expect(screen.getAllByRole("button", { name: "Download" })).toHaveLength(2);
    expect(screen.queryByLabelText("Attach supporting file")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Delete/i })).not.toBeInTheDocument();
});


test("comment list errors follow language changes without another request", async () =>
{
    vi.stubEnv("VITE_API_BASE_URL", "http://localhost/api");
    let calls = 0;
    server.use(http.get(`http://localhost/api/v1/requests/${requestId}/comments`, () =>
    {
        calls += 1;
        return HttpResponse.json({ statusCode: 503, code: "SERVICE_UNAVAILABLE", message: "unavailable", error: "Service Unavailable", requestId: "3f1a2b3c-4d5e-4f70-8192-a3b4c5d6e7f8" }, { status: 503 });
    }));
    render(<PreferencesProvider initialLanguage="en" detectClientLanguage={false}><LanguageControl /><DiscussionFilesPanel detail={baseDetail} /></PreferencesProvider>);
    const alert = await screen.findByText(/3f1a2b3c-4d5e-4f70-8192-a3b4c5d6e7f8/);
    const before = alert.parentElement?.textContent;
    fireEvent.click(screen.getByRole("button", { name: "ไทย" }));
    expect(alert.parentElement?.textContent).not.toBe(before);
    expect(alert).toHaveTextContent("3f1a2b3c-4d5e-4f70-8192-a3b4c5d6e7f8");
    expect(calls).toBe(1);
});


test.each(["working", "revisions", "submitted", "comment", "download"])("%s collaboration failure follows language without repeating the operation", async (operation) =>
{
    const failure = new ApiFailure({ kind: "http", status: 503, code: "SERVICE_UNAVAILABLE", message: "SELECT private", requestId: "collab-id" });
    vi.spyOn(requestApi, "listComments").mockResolvedValue({ items: [], pagination: makePage(0) });
    const revisions = vi.spyOn(requestApi, "revisions").mockImplementation(async () =>
    {
        if (operation === "revisions") throw failure;
        return { items: [makeRevisionMeta(1, submittedRevId)], pagination: makePage(1) };
    });
    const attachments = vi.spyOn(requestApi, "listAttachments").mockImplementation(async (_id, query) =>
    {
        if ((operation === "working" && query?.revisionId === workingRevId) || (operation === "submitted" && query?.revisionId === submittedRevId)) throw failure;
        return { items: query?.revisionId === submittedRevId ? [makeAttachment(1, submittedRevId)] : [], pagination: makePage(1) };
    });
    const post = vi.spyOn(requestApi, "createComment").mockRejectedValue(failure);
    const download = vi.spyOn(requestApi, "downloadAttachment").mockRejectedValue(failure);
    const detail: RequestDetail = { ...baseDetail, status: "RETURNED", revisionNumber: 1, submittedRevision: { id: submittedRevId, revisionNumber: 1, formDefinitionVersionId: versionId, fields: {}, lineItems: [], amount: null, currency: null, submittedAt: "2026-11-06T09:00:00Z", submittedBy: ownerId } };
    render(<PreferencesProvider initialLanguage="en" detectClientLanguage={false}><LanguageControl /><DiscussionFilesPanel detail={detail} /></PreferencesProvider>);
    if (operation === "comment")
    {
        fireEvent.change(await screen.findByLabelText("Add a comment"), { target: { value: "Keep this comment" } });
        fireEvent.click(screen.getByRole("button", { name: "Post comment" }));
    }
    if (operation === "download") fireEvent.click(await screen.findByRole("button", { name: "Download" }));
    const id = await screen.findByText(/collab-id/);
    if (operation === "working" || operation === "comment") await screen.findByText("evidence-1.pdf");
    expect(screen.getByText(/The service is temporarily unavailable/)).toBeVisible();
    const calls = [revisions.mock.calls.length, attachments.mock.calls.length, post.mock.calls.length, download.mock.calls.length];
    fireEvent.click(screen.getByRole("button", { name: "ไทย" }));
    expect(screen.queryByText(/The service is temporarily unavailable/)).not.toBeInTheDocument();
    expect(id).toHaveTextContent("collab-id");
    expect([revisions.mock.calls.length, attachments.mock.calls.length, post.mock.calls.length, download.mock.calls.length]).toEqual(calls);
    if (operation === "comment") expect(screen.getByDisplayValue("Keep this comment")).toBeVisible();
});


test("pending comment failure uses the new locale and retains the draft without resubmitting", async () =>
{
    vi.spyOn(requestApi, "listComments").mockResolvedValue({ items: [], pagination: makePage(0) });
    vi.spyOn(requestApi, "listAttachments").mockResolvedValue({ items: [], pagination: makePage(0) });
    let reject!: (reason: unknown) => void;
    const post = vi.spyOn(requestApi, "createComment").mockReturnValue(new Promise((_resolve, fail) =>
    {
        reject = fail;
    }));
    render(<PreferencesProvider initialLanguage="en" detectClientLanguage={false}><LanguageControl /><DiscussionFilesPanel detail={baseDetail} /></PreferencesProvider>);
    fireEvent.change(await screen.findByLabelText("Add a comment"), { target: { value: "Retain my draft" } });
    fireEvent.click(screen.getByRole("button", { name: "Post comment" }));
    fireEvent.click(screen.getByRole("button", { name: "ไทย" }));
    await act(async () => reject(new ApiFailure({ kind: "http", status: 503, code: "SERVICE_UNAVAILABLE", message: "unavailable", requestId: "pending-id" })));
    expect(await screen.findByText(/pending-id/)).toBeVisible();
    expect(screen.queryByText(/The service is temporarily unavailable/)).not.toBeInTheDocument();
    expect(screen.getByDisplayValue("Retain my draft")).toBeVisible();
    expect(post).toHaveBeenCalledTimes(1);
});

test("terminal comment authorization failure remains terminal when language changes", async () =>
{
    const list = vi.spyOn(requestApi, "listComments").mockRejectedValue(new ApiFailure({ kind: "http", status: 403, code: "FORBIDDEN", message: "denied", requestId: "terminal-id" }));
    vi.spyOn(requestApi, "listAttachments").mockResolvedValue({ items: [], pagination: makePage(0) });
    render(<PreferencesProvider initialLanguage="en" detectClientLanguage={false}><LanguageControl /><DiscussionFilesPanel detail={baseDetail} /></PreferencesProvider>);
    await screen.findByText(/terminal-id/);
    expect(screen.queryByRole("button", { name: "Retry comments" })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "ไทย" }));
    expect(screen.queryByRole("button", { name: /Retry comments/ })).not.toBeInTheDocument();
    expect(screen.getByText(/terminal-id/)).toBeVisible();
    expect(list).toHaveBeenCalledTimes(1);
});

test("account change discards a pending previous account collaboration failure", async () =>
{
    let reject!: (reason: unknown) => void;
    vi.spyOn(requestApi, "listComments").mockReturnValueOnce(new Promise((_resolve, fail) =>
    {
        reject = fail;
    })).mockResolvedValue({ items: [], pagination: makePage(0) });
    vi.spyOn(requestApi, "listAttachments").mockResolvedValue({ items: [], pagination: makePage(0) });
    const view = render(<DiscussionFilesPanel detail={baseDetail} />);
    session.generation += 1;
    session.user = { id: reviewerId, displayName: "Reviewer", roles: ["REVIEWER"] };
    view.rerender(<DiscussionFilesPanel detail={baseDetail} />);
    await act(async () => reject(new ApiFailure({ kind: "http", status: 503, message: "old", requestId: "old-account-id" })));
    expect(screen.queryByText(/old-account-id/)).not.toBeInTheDocument();
    expect(await screen.findByText("No comments yet.")).toBeVisible();
});


test("comment required and maximum length validation follows Thai and the shared limit", async () =>
{
    vi.spyOn(requestApi, "listComments").mockResolvedValue({ items: [], pagination: makePage(0) });
    vi.spyOn(requestApi, "listAttachments").mockResolvedValue({ items: [], pagination: makePage(0) });
    const post = vi.spyOn(requestApi, "createComment");
    render(<PreferencesProvider initialLanguage="en" detectClientLanguage={false}><LanguageControl /><DiscussionFilesPanel detail={baseDetail} /></PreferencesProvider>);
    const input = await screen.findByLabelText("Add a comment");
    fireEvent.click(screen.getByRole("button", { name: "Post comment" }));
    expect(screen.getByText("Enter a comment before posting.")).toBeVisible();
    fireEvent.click(screen.getByRole("button", { name: "ไทย" }));
    expect(screen.getByText("กรุณาเขียนความคิดเห็นก่อนส่ง")).toBeVisible();
    fireEvent.change(input, { target: { value: "a".repeat(MAX_COMMENT_BODY_LENGTH + 1) } });
    fireEvent.click(screen.getByRole("button", { name: "ส่งความคิดเห็น" }));
    expect(screen.getByText(`ความคิดเห็นต้องมีความยาวไม่เกิน ${MAX_COMMENT_BODY_LENGTH} ตัวอักษร`)).toBeVisible();
    expect(post).not.toHaveBeenCalled();
});
