import { act, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { createMemoryRouter, RouterProvider } from "react-router";
import { http, HttpResponse } from "msw";
import { afterAll, afterEach, beforeAll, beforeEach, expect, test, vi } from "vitest";
import type { AttachmentDTO, IRequestTypeSearchResult, PublishedRequestType, RequestDetail } from "@workflow/contracts";
type Pagination = IRequestTypeSearchResult["pagination"];
import { requestApi } from "../../app/api/requests";
import { beginSession, currentGeneration, endSession } from "../../app/api/tokenStore";
import { RequestWizard } from "../../app/modules/requests/RequestWizard";
import { WorkingAttachmentsUploader } from "../../app/modules/requests/WorkingAttachmentsUploader";
import { LanguageControl } from "../../app/components/preferences/LanguageControl";
import { PreferencesProvider } from "../../app/modules/preferences/preferencesContext";
import { server } from "../helpers/server";

const ownerId = "7bb91ef4-5982-405f-8bd5-61b5c3cf410b";
const typeId = "8bb91ef4-5982-405f-8bd5-61b5c3cf410b";
const versionId = "9bb91ef4-5982-405f-8bd5-61b5c3cf410b";
const savedRequestId = "abb91ef4-5982-405f-8bd5-61b5c3cf410b";
const workingRevId = "bbb91ef4-5982-405f-8bd5-61b5c3cf410b";

const session = vi.hoisted(() => ({
    generation: 0,
    user: { id: "7bb91ef4-5982-405f-8bd5-61b5c3cf410b", displayName: "Requester", roles: ["REQUESTER"] as string[], department: { id: "dep-1", name: "Operations" } },
}));

vi.mock("../../app/modules/auth/sessionContext", () => ({ useSession: () => session }));

interface IFakeXhrInstance
{
    method: string;
    url: string;
    withCredentials: boolean;
    headers: Record<string, string>;
    body: FormData | null;
    status: number;
    statusText: string;
    responseText: string;
    responseHeaders: Record<string, string>;
    aborted: boolean;
    upload: {
        onprogress: ((event: ProgressEvent) => void) | null;
        onloadend: (() => void) | null;
    };
    onload: (() => void) | null;
    onerror: (() => void) | null;
    onabort: (() => void) | null;
    ontimeout: (() => void) | null;
    open(method: string, url: string): void;
    setRequestHeader(name: string, value: string): void;
    getResponseHeader(name: string): string | null;
    send(body: FormData): void;
    abort(): void;
}

const xhrInstances: IFakeXhrInstance[] = [];
const OriginalXhr = globalThis.XMLHttpRequest;

class FakeXMLHttpRequest implements IFakeXhrInstance
{
    public method = "";
    public url = "";
    public withCredentials = true;
    public headers: Record<string, string> = {};
    public body: FormData | null = null;
    public status = 0;
    public statusText = "";
    public responseText = "";
    public responseHeaders: Record<string, string> = {};
    public aborted = false;
    public upload = {
        onprogress: null as ((event: ProgressEvent) => void) | null,
        onloadend: null as (() => void) | null,
    };
    public onload: (() => void) | null = null;
    public onerror: (() => void) | null = null;
    public onabort: (() => void) | null = null;
    public ontimeout: (() => void) | null = null;

    constructor()
    {
        xhrInstances.push(this);
    }

    public open(method: string, url: string): void
    {
        this.method = method;
        this.url = url;
    }

    public setRequestHeader(name: string, value: string): void
    {
        this.headers[name] = value;
    }

    public getResponseHeader(name: string): string | null
    {
        return this.responseHeaders[name.toLowerCase()] ?? null;
    }

    public send(body: FormData): void
    {
        this.body = body;
    }

    public abort(): void
    {
        this.aborted = true;
        this.onabort?.();
    }
}

const showDescriptor = Object.getOwnPropertyDescriptor(HTMLDialogElement.prototype, "showModal");
const closeDescriptor = Object.getOwnPropertyDescriptor(HTMLDialogElement.prototype, "close");

beforeAll(() =>
{
    Object.defineProperty(HTMLDialogElement.prototype, "showModal", { configurable: true, value: function (this: HTMLDialogElement)
    {
        this.open = true;
    } });
    Object.defineProperty(HTMLDialogElement.prototype, "close", { configurable: true, value: function (this: HTMLDialogElement)
    {
        this.open = false;
    } });
});

afterAll(() =>
{
    globalThis.XMLHttpRequest = OriginalXhr;
    if (showDescriptor) Object.defineProperty(HTMLDialogElement.prototype, "showModal", showDescriptor);
    else delete (HTMLDialogElement.prototype as Partial<HTMLDialogElement>).showModal;
    if (closeDescriptor) Object.defineProperty(HTMLDialogElement.prototype, "close", closeDescriptor);
    else delete (HTMLDialogElement.prototype as Partial<HTMLDialogElement>).close;
});

beforeEach(() =>
{
    session.generation = currentGeneration();
    session.user = { id: ownerId, displayName: "Requester", roles: ["REQUESTER"], department: { id: "dep-1", name: "Operations" } };
});

afterEach(() =>
{
    globalThis.XMLHttpRequest = OriginalXhr;
    xhrInstances.length = 0;
    vi.restoreAllMocks();
    endSession();
    session.generation = currentGeneration();
    session.user = { id: ownerId, displayName: "Requester", roles: ["REQUESTER"], department: { id: "dep-1", name: "Operations" } };
});

function makeType(supportsLineItems: boolean): PublishedRequestType
{
    return {
        id: typeId,
        code: "OPS",
        name: { en: "Operations" },
        versionId,
        versionNumber: 1,
        isEnabled: true,
        supportsLineItems,
        monetary: supportsLineItems,
        publishedAt: "2026-11-06T00:00:00Z",
        fields: [],
    };
}

function makeDraftDetail(): RequestDetail
{
    return {
        id: savedRequestId,
        typeId,
        typeCode: "OPS",
        title: "Travel budget",
        justification: "Conference travel",
        priority: "MEDIUM",
        status: "DRAFT",
        requestNumber: null,
        requester: { id: ownerId, email: "owner@example.test", displayName: "Requester", roles: ["REQUESTER"], isActive: true, department: { id: "dep-1", name: "Operations", code: "OPS", isActive: true } },
        department: { id: "dep-1", name: "Operations", code: "OPS", isActive: true },
        revisionNumber: null,
        currentCycleId: null,
        createdAt: "2026-11-06T00:00:00Z",
        updatedAt: "2026-11-06T00:00:00Z",
        submittedAt: null,
        version: 1,
        workingRevision: { id: workingRevId, revisionNumber: 1, formDefinitionVersionId: versionId, fields: {}, lineItems: [], amount: null, currency: null, submittedAt: null, submittedBy: null },
        submittedRevision: null,
        currentStageNumber: null,
        currentApprovers: [],
        availableActions: ["EDIT_DRAFT", "SUBMIT"],
    };
}

function makeAttachment(index: number, fileName: string, sizeBytes = 2048): AttachmentDTO
{
    return {
        id: `30000000-0000-4000-8000-${String(index).padStart(12, "0")}`,
        requestId: savedRequestId,
        workingOrSubmittedRevisionId: workingRevId,
        fileName,
        mediaType: "application/pdf",
        sizeBytes,
        uploadedBy: ownerId,
        uploadedAt: "2026-11-06T00:05:00Z",
    };
}

function makePage(totalCount: number): Pagination
{
    return {
        currentPage: 1,
        pageSize: 100,
        totalPages: totalCount === 0 ? 0 : 1,
        totalCount,
        hasPrevious: false,
        hasNext: false,
    };
}

async function advanceToStep4(user: ReturnType<typeof userEvent.setup>, supportsLineItems: boolean, fillRequired = true)
{
    vi.stubEnv("VITE_API_BASE_URL", "http://localhost/api");
    const reqType = makeType(supportsLineItems);
    server.use(
        http.post("http://localhost/api/v1/request-types/search", () =>
            HttpResponse.json([reqType], { headers: { "X-Pagination": JSON.stringify(makePage(1)) } })),
    );

    const view = render(<RouterProvider router={createMemoryRouter([{ path: "/", Component: RequestWizard }])} />);
    await user.selectOptions(await screen.findByRole("combobox", { name: "Request type (required)" }), typeId);
    await user.click(screen.getByRole("button", { name: /^Next$/ }));

    if (fillRequired)
    {
        await user.type(screen.getByLabelText("Title (required)"), "Travel budget");
        await user.type(screen.getByLabelText("Justification (required)"), "Conference travel");
    }
    else
    {
        await user.type(screen.getByLabelText("Title (required)"), "Draft title");
        await user.type(screen.getByLabelText("Justification (required)"), "Draft justification");
    }

    await user.click(screen.getByRole("button", { name: /^Next$/ }));
    await user.click(screen.getByRole("button", { name: /^Next$/ }));
    expect(screen.getByRole("heading", { name: "Items & Attachments" })).toBeVisible();
    return view;
}

test("ATT-UI-01 shows Step 4 Items & Attachments with uploader and without line-item editor when supportsLineItems is false", async () =>
{
    const user = userEvent.setup({ applyAccept: false });
    await advanceToStep4(user, false);

    expect(screen.getByLabelText("Attach supporting file")).toBeVisible();
    expect(screen.queryByRole("button", { name: "Add item" })).not.toBeInTheDocument();
});

test("ATT-UI-02 shows both LineItemsEditor and working-revision attachment uploader when supportsLineItems is true", async () =>
{
    const user = userEvent.setup({ applyAccept: false });
    await advanceToStep4(user, true);

    expect(screen.getByRole("button", { name: "Add item" })).toBeVisible();
    expect(screen.getByLabelText("Attach supporting file")).toBeVisible();
});

test("ATT-UI-03 auto-saves unsaved draft before uploading file via XHR with Bearer token and workingRevisionId", async () =>
{
    globalThis.XMLHttpRequest = FakeXMLHttpRequest as unknown as typeof XMLHttpRequest;
    beginSession("wizard-jwt");
    session.generation = currentGeneration();

    const draftDetail = makeDraftDetail();
    const createSpy = vi.spyOn(requestApi, "create").mockResolvedValue(draftDetail);
    vi.spyOn(requestApi, "listAttachments").mockResolvedValue({ items: [], pagination: makePage(0) });

    const user = userEvent.setup({ applyAccept: false });
    await advanceToStep4(user, false);

    const file = new File(["%PDF-1.4\n"], "quote.pdf", { type: "application/pdf" });
    await user.upload(screen.getByLabelText("Attach supporting file"), file);

    await waitFor(() => expect(createSpy).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(xhrInstances).toHaveLength(1));

    const xhr = xhrInstances[0]!;
    expect(xhr.method).toBe("POST");
    expect(xhr.url).toBe(`http://localhost/api/v1/requests/${savedRequestId}/attachments`);
    expect(xhr.withCredentials).toBe(false);
    expect(xhr.headers["Authorization"]).toBe("Bearer wizard-jwt");
    expect(xhr.body?.get("file")).toBe(file);
    expect(xhr.body?.get("workingRevisionId")).toBe(workingRevId);
});

test("ATT-UI-04 prevents upload and preserves inputs when draft save fails before upload", async () =>
{
    globalThis.XMLHttpRequest = FakeXMLHttpRequest as unknown as typeof XMLHttpRequest;
    vi.spyOn(requestApi, "create").mockRejectedValue(new Error("Server error"));

    const user = userEvent.setup({ applyAccept: false });
    await advanceToStep4(user, false);

    const file = new File(["%PDF-1.4\n"], "quote.pdf", { type: "application/pdf" });
    await user.upload(screen.getByLabelText("Attach supporting file"), file);

    expect(await screen.findByRole("alert")).toBeVisible();
    expect(xhrInstances).toHaveLength(0);

    await user.click(screen.getByRole("button", { name: "Back" }));
    await user.click(screen.getByRole("button", { name: "Back" }));
    expect(screen.getByLabelText("Title (required)")).toHaveValue("Travel budget");
    expect(screen.getByLabelText("Justification (required)")).toHaveValue("Conference travel");
});

test("ATT-UI-05 tracks XHR progress Uploading (50%) -> Finalizing -> Uploaded with file metadata", async () =>
{
    globalThis.XMLHttpRequest = FakeXMLHttpRequest as unknown as typeof XMLHttpRequest;
    vi.spyOn(requestApi, "create").mockResolvedValue(makeDraftDetail());
    vi.spyOn(requestApi, "listAttachments").mockResolvedValue({ items: [], pagination: makePage(0) });

    const user = userEvent.setup({ applyAccept: false });
    await advanceToStep4(user, false);

    const file = new File(["%PDF-1.4\n"], "proposal.pdf", { type: "application/pdf" });
    await user.upload(screen.getByLabelText("Attach supporting file"), file);

    await waitFor(() => expect(xhrInstances).toHaveLength(1));
    const xhr = xhrInstances[0]!;

    await act(async () =>
    {
        xhr.upload.onprogress?.({ lengthComputable: true, loaded: 50, total: 100 } as ProgressEvent);
    });
    expect(screen.getByText("Uploading (50%)")).toBeVisible();

    await act(async () =>
    {
        xhr.upload.onloadend?.();
    });
    expect(screen.getByText("Finalizing")).toBeVisible();

    const uploadedDto = makeAttachment(1, "proposal.pdf", 2048);
    await act(async () =>
    {
        xhr.status = 201;
        xhr.responseText = JSON.stringify(uploadedDto);
        xhr.onload?.();
    });

    expect(await screen.findByText("Uploaded")).toBeVisible();
    expect(screen.getByText("proposal.pdf")).toBeVisible();
    expect(screen.getByText(/2\.0 KB/)).toBeVisible();
});

test("ATT-UI-06 reconciles UNKNOWN drop during Finalizing conservatively with server list (candidate vs absent)", async () =>
{
    globalThis.XMLHttpRequest = FakeXMLHttpRequest as unknown as typeof XMLHttpRequest;
    vi.spyOn(requestApi, "create").mockResolvedValue(makeDraftDetail());
    const listSpy = vi.spyOn(requestApi, "listAttachments").mockResolvedValue({ items: [], pagination: makePage(0) });

    const user = userEvent.setup({ applyAccept: false });
    await advanceToStep4(user, false);

    const fileA = new File(["%PDF-1.4\n"], "committed.pdf", { type: "application/pdf" });
    await user.upload(screen.getByLabelText("Attach supporting file"), fileA);
    await waitFor(() => expect(xhrInstances).toHaveLength(1));

    const committedDto = makeAttachment(1, "committed.pdf", fileA.size);
    let releaseReconcile!: (value: { items: AttachmentDTO[]; pagination: Pagination }) => void;
    listSpy.mockImplementationOnce(() => new Promise((resolve) =>
    {
        releaseReconcile = resolve;
    }));

    await act(async () =>
    {
        xhrInstances[0]!.upload.onloadend?.();
        xhrInstances[0]!.status = 0;
        xhrInstances[0]!.onload?.();
    });

    expect(await screen.findByText("UNKNOWN — verifying with server")).toBeVisible();

    await act(async () => releaseReconcile({ items: [committedDto], pagination: makePage(1) }));
    const workingList = screen.getByRole("list", { name: "Working attachments" });
    expect(within(workingList).getByText("committed.pdf")).toBeVisible();
    expect(within(workingList).getByText("Uploaded")).toBeVisible();
    expect(screen.getByText("UNKNOWN")).toBeVisible();
    expect(screen.getByText(/a matching attachment was found on the server/i)).toBeVisible();
    expect(screen.getByRole("button", { name: "Verify status" })).toBeVisible();
    expect(screen.getByRole("button", { name: "Dismiss committed.pdf" })).toBeVisible();
    expect(screen.queryByRole("button", { name: "Retry" })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: /^Next$/ })).toBeDisabled();

    await user.click(screen.getByRole("button", { name: "Dismiss committed.pdf" }));
    expect(screen.queryByText("UNKNOWN")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: /^Next$/ })).toBeEnabled();

    const fileB = new File(["%PDF-1.4\n"], "absent.pdf", { type: "application/pdf" });
    listSpy.mockResolvedValueOnce({ items: [committedDto], pagination: makePage(1) });
    await user.upload(screen.getByLabelText("Attach supporting file"), fileB);
    await waitFor(() => expect(xhrInstances).toHaveLength(2));

    await act(async () =>
    {
        xhrInstances[1]!.upload.onloadend?.();
        xhrInstances[1]!.onerror?.();
    });

    expect(await screen.findByText("UNKNOWN")).toBeVisible();
    expect(screen.getByText(/the server has not confirmed this upload yet/i)).toBeVisible();
    expect(screen.getByRole("button", { name: "Verify status" })).toBeVisible();
    expect(screen.getByRole("button", { name: "Dismiss absent.pdf" })).toBeVisible();
    expect(screen.queryByRole("button", { name: "Retry" })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: /^Next$/ })).toBeDisabled();
});

test.each([
    [413, "FILE_TOO_LARGE", /10 MB size limit/i],
    [415, "UNSUPPORTED_MEDIA_TYPE", /Unsupported file type/i],
])("ATT-UI-07 / ATT-UI-08 maps %i %s to accessible error while keeping existing files intact", async (status, code, pattern) =>
{
    globalThis.XMLHttpRequest = FakeXMLHttpRequest as unknown as typeof XMLHttpRequest;
    const existing = makeAttachment(1, "already-uploaded.pdf", 1024);
    vi.spyOn(requestApi, "create").mockResolvedValue(makeDraftDetail());
    vi.spyOn(requestApi, "listAttachments").mockResolvedValue({ items: [existing], pagination: makePage(1) });

    const user = userEvent.setup({ applyAccept: false });
    await advanceToStep4(user, false);

    const firstFile = new File(["%PDF-1.4\n"], "already-uploaded.pdf", { type: "application/pdf" });
    await user.upload(screen.getByLabelText("Attach supporting file"), firstFile);
    await waitFor(() => expect(xhrInstances).toHaveLength(1));
    await act(async () =>
    {
        xhrInstances[0]!.status = 201;
        xhrInstances[0]!.responseText = JSON.stringify(existing);
        xhrInstances[0]!.onload?.();
    });
    expect(await screen.findByText("already-uploaded.pdf")).toBeVisible();

    const badFile = new File(["bad"], "bad-file.bin", { type: "application/octet-stream" });
    await user.upload(screen.getByLabelText("Attach supporting file"), badFile);
    await waitFor(() => expect(xhrInstances).toHaveLength(2));
    await act(async () =>
    {
        xhrInstances[1]!.status = status;
        xhrInstances[1]!.responseText = JSON.stringify({
            statusCode: status,
            code,
            message: "Server rejected file",
            error: code,
            requestId: "err-req-1",
        });
        xhrInstances[1]!.onload?.();
    });

    expect(await screen.findByRole("alert")).toHaveTextContent(pattern);
    expect(screen.getByText("already-uploaded.pdf")).toBeVisible();
});

test("ATT-UI-12 Step 5 Review & Submit summarizes uploaded attachment filenames, sizes, and count", async () =>
{
    globalThis.XMLHttpRequest = FakeXMLHttpRequest as unknown as typeof XMLHttpRequest;
    const file1Dto = makeAttachment(1, "budget-sheet.pdf", 1536);
    const file2Dto = makeAttachment(2, "receipt.png", 3 * 1024 * 1024);
    vi.spyOn(requestApi, "create").mockResolvedValue(makeDraftDetail());
    const listSpy = vi.spyOn(requestApi, "listAttachments").mockResolvedValue({ items: [], pagination: makePage(0) });

    const user = userEvent.setup({ applyAccept: false });
    await advanceToStep4(user, false);

    await user.upload(screen.getByLabelText("Attach supporting file"), [
        new File(["a"], "budget-sheet.pdf", { type: "application/pdf" }),
        new File(["b"], "receipt.png", { type: "image/png" }),
    ]);

    await waitFor(() => expect(xhrInstances).toHaveLength(2));
    await act(async () =>
    {
        xhrInstances[0]!.status = 201;
        xhrInstances[0]!.responseText = JSON.stringify(file1Dto);
        xhrInstances[0]!.onload?.();
        xhrInstances[1]!.status = 201;
        xhrInstances[1]!.responseText = JSON.stringify(file2Dto);
        xhrInstances[1]!.onload?.();
    });

    expect(await screen.findByText("2 / 10 files")).toBeVisible();
    listSpy.mockResolvedValueOnce({ items: [file1Dto, file2Dto], pagination: makePage(2) });
    await user.click(screen.getByRole("button", { name: /^Next$/ }));
    expect(screen.getByRole("heading", { name: "Review & Submit" })).toBeVisible();
    expect(await screen.findByRole("heading", { name: "Attachments (2)" })).toBeVisible();
    const summaryList = screen.getByRole("list", { name: "Review attachments" });
    expect(summaryList).toHaveTextContent("budget-sheet.pdf");
    expect(summaryList).toHaveTextContent("1.5 KB");
    expect(summaryList).toHaveTextContent("receipt.png");
    expect(summaryList).toHaveTextContent("3.0 MB");
});

test("ATT-UI-13 aborts active XHR upload and attachment fetch and clears attachment list when session generation increments", async () =>
{
    vi.stubEnv("VITE_API_BASE_URL", "http://localhost/api");
    server.use(
        http.post("http://localhost/api/v1/request-types/search", () =>
            HttpResponse.json([makeType(false)], { headers: { "X-Pagination": JSON.stringify(makePage(1)) } })),
    );
    globalThis.XMLHttpRequest = FakeXMLHttpRequest as unknown as typeof XMLHttpRequest;
    const existing = makeAttachment(1, "user-a-file.pdf", 2048);
    const listPending: { signal: AbortSignal | undefined; resolve: (value: { items: AttachmentDTO[]; pagination: Pagination }) => void }[] = [];
    vi.spyOn(requestApi, "listAttachments").mockImplementation((_id, _query, signal) => new Promise((resolve) =>
    {
        listPending.push({ signal, resolve });
    }));

    const draftDetail = makeDraftDetail();
    const user = userEvent.setup({ applyAccept: false });
    const view = render(
        <RouterProvider router={createMemoryRouter([{
            path: "/",
            element: <RequestWizard initial={{
                detail: draftDetail,
                definition: makeType(false),
                content: { typeId, formDefinitionVersionId: versionId, title: "Travel budget", justification: "Conference travel", priority: "MEDIUM", fields: {}, lineItems: [] },
            }} />,
        }])} />,
    );

    await waitFor(() => expect(listPending).toHaveLength(1));
    await act(async () => listPending[0]!.resolve({ items: [existing], pagination: makePage(1) }));

    await user.click(screen.getByRole("button", { name: /^Next$/ }));
    await user.click(screen.getByRole("button", { name: /^Next$/ }));
    expect(await screen.findByText("user-a-file.pdf")).toBeVisible();

    await user.upload(screen.getByLabelText("Attach supporting file"), new File(["%PDF-1.4"], "in-flight.pdf", { type: "application/pdf" }));
    await waitFor(() => expect(xhrInstances).toHaveLength(1));
    expect(xhrInstances[0]!.aborted).toBe(false);

    session.generation = currentGeneration() + 1;
    session.user = { id: "other-user", displayName: "Other User", roles: ["REQUESTER"], department: { id: "dep-2", name: "Finance" } };
    view.rerender(
        <RouterProvider router={createMemoryRouter([{
            path: "/",
            element: <RequestWizard initial={{
                detail: draftDetail,
                definition: makeType(false),
                content: { typeId, formDefinitionVersionId: versionId, title: "Travel budget", justification: "Conference travel", priority: "MEDIUM", fields: {}, lineItems: [] },
            }} />,
        }])} />,
    );

    await waitFor(() => expect(xhrInstances[0]!.aborted).toBe(true));
    expect(screen.queryByText("user-a-file.pdf")).not.toBeInTheDocument();
    expect(screen.queryByText("in-flight.pdf")).not.toBeInTheDocument();
});

test("ATT-UI-15 reconciliation rejects filename-only match when sizeBytes differs", async () =>
{
    globalThis.XMLHttpRequest = FakeXMLHttpRequest as unknown as typeof XMLHttpRequest;
    vi.spyOn(requestApi, "create").mockResolvedValue(makeDraftDetail());
    const listSpy = vi.spyOn(requestApi, "listAttachments").mockResolvedValue({ items: [], pagination: makePage(0) });

    const user = userEvent.setup({ applyAccept: false });
    await advanceToStep4(user, false);

    const file = new File(["%PDF-1.4\n"], "report.pdf", { type: "application/pdf" });
    await user.upload(screen.getByLabelText("Attach supporting file"), file);
    await waitFor(() => expect(xhrInstances).toHaveLength(1));

    const differentSizeDto = makeAttachment(1, "report.pdf", file.size + 500);
    listSpy.mockResolvedValueOnce({ items: [differentSizeDto], pagination: makePage(1) });

    await act(async () =>
    {
        xhrInstances[0]!.upload.onloadend?.();
        xhrInstances[0]!.status = 0;
        xhrInstances[0]!.onload?.();
    });

    expect(await screen.findByText("UNKNOWN")).toBeVisible();
    expect(screen.getByText(/the server has not confirmed this upload yet/i)).toBeVisible();
    expect(screen.getByRole("button", { name: "Verify status" })).toBeVisible();
    expect(screen.queryByRole("button", { name: "Retry" })).not.toBeInTheDocument();
    const pendingList = screen.getByRole("list", { name: "Pending file uploads" });
    expect(within(pendingList).queryByText("Uploaded")).not.toBeInTheDocument();
    const workingList = screen.getByRole("list", { name: "Working attachments" });
    expect(within(workingList).getByText("report.pdf")).toBeVisible();
    expect(within(workingList).getByText("Uploaded")).toBeVisible();
});

test("ATT-UI-16 reconciliation keeps UNKNOWN state when multiple filename and size candidates match", async () =>
{
    globalThis.XMLHttpRequest = FakeXMLHttpRequest as unknown as typeof XMLHttpRequest;
    vi.spyOn(requestApi, "create").mockResolvedValue(makeDraftDetail());
    const listSpy = vi.spyOn(requestApi, "listAttachments").mockResolvedValue({ items: [], pagination: makePage(0) });

    const user = userEvent.setup({ applyAccept: false });
    await advanceToStep4(user, false);

    const file = new File(["%PDF-1.4\n"], "dup.pdf", { type: "application/pdf" });
    await user.upload(screen.getByLabelText("Attach supporting file"), file);
    await waitFor(() => expect(xhrInstances).toHaveLength(1));

    const match1 = makeAttachment(1, "dup.pdf", file.size);
    const match2 = makeAttachment(2, "dup.pdf", file.size);
    listSpy.mockResolvedValueOnce({ items: [match1, match2], pagination: makePage(2) });

    await act(async () =>
    {
        xhrInstances[0]!.upload.onloadend?.();
        xhrInstances[0]!.status = 0;
        xhrInstances[0]!.onload?.();
    });

    expect(await screen.findByText("UNKNOWN")).toBeVisible();
    expect(screen.getByRole("button", { name: "Verify status" })).toBeVisible();
    expect(screen.getByText(/multiple matching attachments/i)).toBeVisible();
});

test("ATT-UI-17 reconciliation ignores existing attachment with matching filename and size", async () =>
{
    globalThis.XMLHttpRequest = FakeXMLHttpRequest as unknown as typeof XMLHttpRequest;
    vi.spyOn(requestApi, "create").mockResolvedValue(makeDraftDetail());
    const listSpy = vi.spyOn(requestApi, "listAttachments").mockResolvedValue({ items: [], pagination: makePage(0) });

    const user = userEvent.setup({ applyAccept: false });
    await advanceToStep4(user, false);

    const file = new File(["%PDF-1.4\n"], "same.pdf", { type: "application/pdf" });
    const existingDto = makeAttachment(1, "same.pdf", file.size);

    await user.upload(screen.getByLabelText("Attach supporting file"), file);
    await waitFor(() => expect(xhrInstances).toHaveLength(1));
    await act(async () =>
    {
        xhrInstances[0]!.status = 201;
        xhrInstances[0]!.responseText = JSON.stringify(existingDto);
        xhrInstances[0]!.onload?.();
    });
    expect(await screen.findByText("Uploaded")).toBeVisible();

    listSpy.mockResolvedValueOnce({ items: [existingDto], pagination: makePage(1) });
    await user.upload(screen.getByLabelText("Attach supporting file"), new File(["%PDF-1.4\n"], "same.pdf", { type: "application/pdf" }));
    await waitFor(() => expect(xhrInstances).toHaveLength(2));

    await act(async () =>
    {
        xhrInstances[1]!.upload.onloadend?.();
        xhrInstances[1]!.status = 0;
        xhrInstances[1]!.onload?.();
    });

    expect(await screen.findByText("UNKNOWN")).toBeVisible();
    expect(screen.getByRole("button", { name: "Verify status" })).toBeVisible();
    expect(screen.queryByRole("button", { name: "Retry" })).not.toBeInTheDocument();
});

test("ATT-UI-18 reconciliation preserves UNKNOWN state when server list request fails", async () =>
{
    globalThis.XMLHttpRequest = FakeXMLHttpRequest as unknown as typeof XMLHttpRequest;
    vi.spyOn(requestApi, "create").mockResolvedValue(makeDraftDetail());
    const listSpy = vi.spyOn(requestApi, "listAttachments").mockResolvedValue({ items: [], pagination: makePage(0) });

    const user = userEvent.setup({ applyAccept: false });
    await advanceToStep4(user, false);

    const file = new File(["%PDF-1.4\n"], "offline.pdf", { type: "application/pdf" });
    await user.upload(screen.getByLabelText("Attach supporting file"), file);
    await waitFor(() => expect(xhrInstances).toHaveLength(1));

    listSpy.mockRejectedValueOnce(new Error("Network offline"));

    await act(async () =>
    {
        xhrInstances[0]!.upload.onloadend?.();
        xhrInstances[0]!.status = 0;
        xhrInstances[0]!.onload?.();
    });

    expect(await screen.findByText("UNKNOWN")).toBeVisible();
    expect(screen.getByRole("button", { name: "Verify status" })).toBeVisible();
});

test("ATT-UI-19 reconciliation ignores stale response when session changes mid-reconciliation", async () =>
{
    vi.stubEnv("VITE_API_BASE_URL", "http://localhost/api");
    server.use(
        http.post("http://localhost/api/v1/request-types/search", () =>
            HttpResponse.json([makeType(false)], { headers: { "X-Pagination": JSON.stringify(makePage(1)) } })),
    );
    globalThis.XMLHttpRequest = FakeXMLHttpRequest as unknown as typeof XMLHttpRequest;
    const draftDetail = makeDraftDetail();
    const listSpy = vi.spyOn(requestApi, "listAttachments").mockResolvedValue({ items: [], pagination: makePage(0) });

    const user = userEvent.setup({ applyAccept: false });
    const view = render(
        <RouterProvider router={createMemoryRouter([{
            path: "/",
            element: <RequestWizard initial={{
                detail: draftDetail,
                definition: makeType(false),
                content: { typeId, formDefinitionVersionId: versionId, title: "Travel budget", justification: "Conference travel", priority: "MEDIUM", fields: {}, lineItems: [] },
            }} />,
        }])} />,
    );

    await waitFor(() => expect(listSpy).toHaveBeenCalledTimes(1));
    await user.click(screen.getByRole("button", { name: /^Next$/ }));
    await user.click(screen.getByRole("button", { name: /^Next$/ }));

    const file = new File(["%PDF-1.4\n"], "stale.pdf", { type: "application/pdf" });
    let releaseReconcile!: (value: { items: AttachmentDTO[]; pagination: Pagination }) => void;
    listSpy.mockImplementationOnce(() => new Promise((resolve) =>
    {
        releaseReconcile = resolve;
    }));

    await user.upload(screen.getByLabelText("Attach supporting file"), file);
    await waitFor(() => expect(xhrInstances).toHaveLength(1));

    await act(async () =>
    {
        xhrInstances[0]!.upload.onloadend?.();
        xhrInstances[0]!.status = 0;
        xhrInstances[0]!.onload?.();
    });

    expect(await screen.findByText("UNKNOWN — verifying with server")).toBeVisible();

    session.generation = currentGeneration() + 1;
    session.user = { id: "other-user", displayName: "Other User", roles: ["REQUESTER"], department: { id: "dep-2", name: "Finance" } };
    view.rerender(
        <RouterProvider router={createMemoryRouter([{
            path: "/",
            element: <RequestWizard initial={{
                detail: draftDetail,
                definition: makeType(false),
                content: { typeId, formDefinitionVersionId: versionId, title: "Travel budget", justification: "Conference travel", priority: "MEDIUM", fields: {}, lineItems: [] },
            }} />,
        }])} />,
    );

    await act(async () => releaseReconcile({ items: [makeAttachment(1, "stale.pdf", file.size)], pagination: makePage(1) }));
    expect(screen.queryByText("stale.pdf")).not.toBeInTheDocument();
});

test("ATT-UI-20 concurrent identical uploads do not falsely confirm the second upload using the first upload's ID", async () =>
{
    globalThis.XMLHttpRequest = FakeXMLHttpRequest as unknown as typeof XMLHttpRequest;
    vi.spyOn(requestApi, "create").mockResolvedValue(makeDraftDetail());
    const listSpy = vi.spyOn(requestApi, "listAttachments").mockResolvedValue({ items: [], pagination: makePage(0) });

    const user = userEvent.setup({ applyAccept: false });
    await advanceToStep4(user, false);

    const file1 = new File(["%PDF-1.4\n"], "concurrent.pdf", { type: "application/pdf" });
    const file2 = new File(["%PDF-1.4\n"], "concurrent.pdf", { type: "application/pdf" });
    await user.upload(screen.getByLabelText("Attach supporting file"), [file1, file2]);
    await waitFor(() => expect(xhrInstances).toHaveLength(2));

    const firstDto = makeAttachment(1, "concurrent.pdf", file1.size);
    await act(async () =>
    {
        xhrInstances[0]!.status = 201;
        xhrInstances[0]!.responseText = JSON.stringify(firstDto);
        xhrInstances[0]!.onload?.();
    });
    expect(await screen.findByText("Uploaded")).toBeVisible();

    listSpy.mockResolvedValueOnce({ items: [firstDto], pagination: makePage(1) });
    await act(async () =>
    {
        xhrInstances[1]!.upload.onloadend?.();
        xhrInstances[1]!.status = 0;
        xhrInstances[1]!.onload?.();
    });

    expect(await screen.findByText("UNKNOWN")).toBeVisible();
    expect(screen.getByRole("button", { name: "Verify status" })).toBeVisible();
    expect(screen.queryByRole("button", { name: "Retry" })).not.toBeInTheDocument();
    expect(screen.getAllByText("Uploaded")).toHaveLength(1);
});

test("ATT-UI-LC-01 blocks Next and remains on Step 4 while upload is active", async () =>
{
    globalThis.XMLHttpRequest = FakeXMLHttpRequest as unknown as typeof XMLHttpRequest;
    vi.spyOn(requestApi, "create").mockResolvedValue(makeDraftDetail());
    vi.spyOn(requestApi, "listAttachments").mockResolvedValue({ items: [], pagination: makePage(0) });

    const user = userEvent.setup({ applyAccept: false });
    await advanceToStep4(user, false);

    const file = new File(["%PDF-1.4\n"], "uploading.pdf", { type: "application/pdf" });
    await user.upload(screen.getByLabelText("Attach supporting file"), file);
    await waitFor(() => expect(xhrInstances).toHaveLength(1));

    await act(async () =>
    {
        xhrInstances[0]!.upload.onprogress?.({ lengthComputable: true, loaded: 40, total: 100 } as ProgressEvent);
    });
    expect(screen.getByText("Uploading (40%)")).toBeVisible();

    const nextButton = screen.getByRole("button", { name: /^Next$/ });
    expect(nextButton).toBeDisabled();
    expect(screen.getByText(/Wait for active attachment operations to finish/i)).toBeVisible();
    await user.click(nextButton);
    expect(screen.getByRole("heading", { name: "Items & Attachments" })).toBeVisible();
});

test("ATT-UI-LC-02 blocks Next during Finalizing and re-enables after upload confirms", async () =>
{
    globalThis.XMLHttpRequest = FakeXMLHttpRequest as unknown as typeof XMLHttpRequest;
    vi.spyOn(requestApi, "create").mockResolvedValue(makeDraftDetail());
    const listSpy = vi.spyOn(requestApi, "listAttachments").mockResolvedValue({ items: [], pagination: makePage(0) });

    const user = userEvent.setup({ applyAccept: false });
    await advanceToStep4(user, false);

    const file = new File(["%PDF-1.4\n"], "finalizing.pdf", { type: "application/pdf" });
    await user.upload(screen.getByLabelText("Attach supporting file"), file);
    await waitFor(() => expect(xhrInstances).toHaveLength(1));

    await act(async () =>
    {
        xhrInstances[0]!.upload.onloadend?.();
    });
    expect(screen.getByText("Finalizing")).toBeVisible();

    const nextButton = screen.getByRole("button", { name: /^Next$/ });
    expect(nextButton).toBeDisabled();
    await user.click(nextButton);
    expect(screen.getByRole("heading", { name: "Items & Attachments" })).toBeVisible();

    const dto = makeAttachment(1, "finalizing.pdf", file.size);
    listSpy.mockResolvedValue({ items: [dto], pagination: makePage(1) });
    await act(async () =>
    {
        xhrInstances[0]!.status = 201;
        xhrInstances[0]!.responseText = JSON.stringify(dto);
        xhrInstances[0]!.onload?.();
    });

    expect(await screen.findByText("Uploaded")).toBeVisible();
    expect(nextButton).toBeEnabled();
});

test("ATT-UI-LC-03 and ATT-UI-LC-04 keep UNKNOWN on zero-match reconciliation then show candidate notice on Verify status until dismissed", async () =>
{
    globalThis.XMLHttpRequest = FakeXMLHttpRequest as unknown as typeof XMLHttpRequest;
    vi.spyOn(requestApi, "create").mockResolvedValue(makeDraftDetail());
    const listSpy = vi.spyOn(requestApi, "listAttachments").mockResolvedValue({ items: [], pagination: makePage(0) });

    const user = userEvent.setup({ applyAccept: false });
    await advanceToStep4(user, false);

    const file = new File(["%PDF-1.4\n"], "slow-commit.pdf", { type: "application/pdf" });
    await user.upload(screen.getByLabelText("Attach supporting file"), file);
    await waitFor(() => expect(xhrInstances).toHaveLength(1));

    // First immediate reconciliation GET returns empty while server is still finalizing.
    listSpy.mockResolvedValueOnce({ items: [], pagination: makePage(0) });
    await act(async () =>
    {
        xhrInstances[0]!.upload.onloadend?.();
        xhrInstances[0]!.status = 0;
        xhrInstances[0]!.onload?.();
    });

    // ATT-UI-LC-03: Zero matches stays UNKNOWN without advertising safe retry, and Next remains blocked.
    expect(await screen.findByText("UNKNOWN")).toBeVisible();
    expect(screen.queryByRole("button", { name: "Retry" })).not.toBeInTheDocument();
    expect(screen.queryByText(/retry safely/i)).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: /^Next$/ })).toBeDisabled();

    // ATT-UI-LC-04: Original server finalization finishes; Verify status refreshes server list, keeps UNKNOWN candidate notice without auto-confirm, and unblocks Next only after Dismiss.
    const committedDto = makeAttachment(1, "slow-commit.pdf", file.size);
    listSpy.mockResolvedValueOnce({ items: [committedDto], pagination: makePage(1) });
    await user.click(screen.getByRole("button", { name: "Verify status" }));

    const workingList = await screen.findByRole("list", { name: "Working attachments" });
    expect(within(workingList).getByText("slow-commit.pdf")).toBeVisible();
    expect(within(workingList).getByText("Uploaded")).toBeVisible();
    expect(screen.getByText("UNKNOWN")).toBeVisible();
    expect(screen.getByText(/a matching attachment was found on the server/i)).toBeVisible();
    expect(screen.getByRole("button", { name: "Verify status" })).toBeVisible();
    expect(screen.getByRole("button", { name: "Dismiss slow-commit.pdf" })).toBeVisible();
    expect(screen.queryByRole("button", { name: "Retry" })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: /^Next$/ })).toBeDisabled();

    await user.click(screen.getByRole("button", { name: "Dismiss slow-commit.pdf" }));
    expect(screen.queryByText("UNKNOWN")).not.toBeInTheDocument();
    expect(within(workingList).getByText("slow-commit.pdf")).toBeVisible();
    expect(screen.getByRole("button", { name: /^Next$/ })).toBeEnabled();
});

test("ATT-UI-LC-05 preserves UNKNOWN without automatic confirmation when multiple matches appear", async () =>
{
    globalThis.XMLHttpRequest = FakeXMLHttpRequest as unknown as typeof XMLHttpRequest;
    vi.spyOn(requestApi, "create").mockResolvedValue(makeDraftDetail());
    const listSpy = vi.spyOn(requestApi, "listAttachments").mockResolvedValue({ items: [], pagination: makePage(0) });

    const user = userEvent.setup({ applyAccept: false });
    await advanceToStep4(user, false);

    const file = new File(["%PDF-1.4\n"], "ambiguous.pdf", { type: "application/pdf" });
    await user.upload(screen.getByLabelText("Attach supporting file"), file);
    await waitFor(() => expect(xhrInstances).toHaveLength(1));

    listSpy.mockResolvedValueOnce({
        items: [makeAttachment(1, "ambiguous.pdf", file.size), makeAttachment(2, "ambiguous.pdf", file.size)],
        pagination: makePage(2),
    });
    await act(async () =>
    {
        xhrInstances[0]!.upload.onloadend?.();
        xhrInstances[0]!.status = 0;
        xhrInstances[0]!.onload?.();
    });

    expect(await screen.findByText("UNKNOWN")).toBeVisible();
    expect(screen.getByRole("button", { name: "Verify status" })).toBeVisible();
    expect(screen.getByRole("button", { name: /^Next$/ })).toBeDisabled();
});

test.each([
    ["ATTACHMENT_EMPTY", "Attachment file must not be empty."],
    ["ATTACHMENT_LIMIT_REACHED", "A revision can contain at most 10 attachments."],
])("ATT-UI-LC-06 offers Retry and Dismiss on definite validation failure without locking wizard navigation", async (detailCode, detailMessage) =>
{
    globalThis.XMLHttpRequest = FakeXMLHttpRequest as unknown as typeof XMLHttpRequest;
    vi.spyOn(requestApi, "create").mockResolvedValue(makeDraftDetail());
    vi.spyOn(requestApi, "listAttachments").mockResolvedValue({ items: [], pagination: makePage(0) });

    const user = userEvent.setup({ applyAccept: false });
    await advanceToStep4(user, false);

    const file = new File([detailCode === "ATTACHMENT_EMPTY" ? "" : "content"], "upload.txt", { type: "text/plain" });
    await user.upload(screen.getByLabelText("Attach supporting file"), file);
    await waitFor(() => expect(xhrInstances).toHaveLength(1));

    await act(async () =>
    {
        xhrInstances[0]!.status = 422;
        xhrInstances[0]!.responseText = JSON.stringify({
            statusCode: 422,
            code: "VALIDATION_ERROR",
            message: "Invalid attachment",
            error: "VALIDATION_ERROR",
            requestId: "3c9c1f24-6d0e-4f6a-9d2b-5a7f0c8e4b31",
            details: [{ field: "file", code: detailCode, message: detailMessage }],
        });
        xhrInstances[0]!.onload?.();
    });

    expect(await screen.findByText(detailMessage, { exact: false })).toBeVisible();
    expect(await screen.findByRole("button", { name: "Retry" })).toBeVisible();
    expect(screen.getByRole("button", { name: "Dismiss upload.txt" })).toBeVisible();
    expect(screen.getByRole("button", { name: /^Next$/ })).toBeEnabled();

    await user.click(screen.getByRole("button", { name: "Dismiss upload.txt" }));
    expect(screen.queryByText("upload.txt")).not.toBeInTheDocument();
});

test("ATT-UI-LC-07 distinguishes failed Step 5 attachment refresh from an empty collection and allows retry", async () =>
{
    vi.stubEnv("VITE_API_BASE_URL", "http://localhost/api");
    server.use(
        http.post("http://localhost/api/v1/request-types/search", () =>
            HttpResponse.json([makeType(false)], { headers: { "X-Pagination": JSON.stringify(makePage(1)) } })),
    );
    const draftDetail = makeDraftDetail();
    const listSpy = vi.spyOn(requestApi, "listAttachments")
        .mockResolvedValueOnce({ items: [], pagination: makePage(0) })
        .mockRejectedValueOnce(new Error("Temporary attachment read outage"))
        .mockResolvedValueOnce({ items: [makeAttachment(1, "recovered-on-review.pdf", 4096)], pagination: makePage(1) });

    const user = userEvent.setup({ applyAccept: false });
    render(
        <RouterProvider router={createMemoryRouter([{
            path: "/",
            element: <RequestWizard initial={{
                detail: draftDetail,
                definition: makeType(false),
                content: { typeId, formDefinitionVersionId: versionId, title: "Travel budget", justification: "Conference travel", priority: "MEDIUM", fields: {}, lineItems: [] },
            }} />,
        }])} />,
    );

    await waitFor(() => expect(listSpy).toHaveBeenCalledTimes(1));
    await user.click(screen.getByRole("button", { name: /^Next$/ }));
    await user.click(screen.getByRole("button", { name: /^Next$/ }));
    await user.click(screen.getByRole("button", { name: /^Next$/ }));

    expect(screen.getByRole("heading", { name: "Review & Submit" })).toBeVisible();
    expect(await screen.findByRole("alert")).toHaveTextContent(/Could not load working attachments/i);
    expect(screen.queryByText("No attachments uploaded.")).not.toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "Attachments (0)" })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Submit request" })).toBeDisabled();

    await user.click(screen.getByRole("button", { name: "Retry attachments" }));
    expect(await screen.findByText("recovered-on-review.pdf")).toBeVisible();
    expect(screen.getByRole("heading", { name: "Attachments (1)" })).toBeVisible();
    expect(screen.getByRole("button", { name: "Submit request" })).toBeEnabled();
});

test("ATT-UI-LC-08 refreshes finalized attachment into Step 5 while preserving entered form values", async () =>
{
    globalThis.XMLHttpRequest = FakeXMLHttpRequest as unknown as typeof XMLHttpRequest;
    vi.spyOn(requestApi, "create").mockResolvedValue(makeDraftDetail());
    const listSpy = vi.spyOn(requestApi, "listAttachments").mockResolvedValue({ items: [], pagination: makePage(0) });

    const user = userEvent.setup({ applyAccept: false });
    await advanceToStep4(user, false);

    const file = new File(["%PDF-1.4\n"], "final-evidence.pdf", { type: "application/pdf" });
    await user.upload(screen.getByLabelText("Attach supporting file"), file);
    await waitFor(() => expect(xhrInstances).toHaveLength(1));

    const uploadedDto = makeAttachment(1, "final-evidence.pdf", file.size);
    const serverRefreshedDto = makeAttachment(2, "server-confirmed.pdf", 8192);
    await act(async () =>
    {
        xhrInstances[0]!.status = 201;
        xhrInstances[0]!.responseText = JSON.stringify(uploadedDto);
        xhrInstances[0]!.onload?.();
    });

    listSpy.mockResolvedValueOnce({ items: [serverRefreshedDto], pagination: makePage(1) });
    await user.click(screen.getByRole("button", { name: /^Next$/ }));

    expect(screen.getByRole("heading", { name: "Review & Submit" })).toBeVisible();
    expect(await screen.findByText("server-confirmed.pdf")).toBeVisible();
    expect(screen.getByRole("heading", { name: "Attachments (1)" })).toBeVisible();
    expect(screen.getByText("Travel budget")).toBeVisible();
    expect(screen.getByText("Conference travel")).toBeVisible();
});

test("ATT-UI-LC-09 aborts active upload and clears attachment/navigation state on account switch", async () =>
{
    vi.stubEnv("VITE_API_BASE_URL", "http://localhost/api");
    server.use(
        http.post("http://localhost/api/v1/request-types/search", () =>
            HttpResponse.json([makeType(false)], { headers: { "X-Pagination": JSON.stringify(makePage(1)) } })),
    );
    globalThis.XMLHttpRequest = FakeXMLHttpRequest as unknown as typeof XMLHttpRequest;
    const draftDetail = makeDraftDetail();
    vi.spyOn(requestApi, "listAttachments").mockResolvedValue({ items: [], pagination: makePage(0) });

    const user = userEvent.setup({ applyAccept: false });
    const view = render(
        <RouterProvider router={createMemoryRouter([{
            path: "/",
            element: <RequestWizard initial={{
                detail: draftDetail,
                definition: makeType(false),
                content: { typeId, formDefinitionVersionId: versionId, title: "Travel budget", justification: "Conference travel", priority: "MEDIUM", fields: {}, lineItems: [] },
            }} />,
        }])} />,
    );

    await user.click(screen.getByRole("button", { name: /^Next$/ }));
    await user.click(screen.getByRole("button", { name: /^Next$/ }));

    await user.upload(screen.getByLabelText("Attach supporting file"), new File(["%PDF-1.4\n"], "switching.pdf", { type: "application/pdf" }));
    await waitFor(() => expect(xhrInstances).toHaveLength(1));
    expect(screen.getByRole("button", { name: /^Next$/ })).toBeDisabled();

    session.generation = currentGeneration() + 1;
    session.user = { id: "other-user-id", displayName: "Other User", roles: ["REQUESTER"], department: { id: "dep-2", name: "Finance" } };
    view.rerender(
        <RouterProvider router={createMemoryRouter([{
            path: "/",
            element: <RequestWizard initial={{
                detail: draftDetail,
                definition: makeType(false),
                content: { typeId, formDefinitionVersionId: versionId, title: "Travel budget", justification: "Conference travel", priority: "MEDIUM", fields: {}, lineItems: [] },
            }} />,
        }])} />,
    );

    await waitFor(() => expect(xhrInstances[0]!.aborted).toBe(true));
    expect(screen.queryByText("switching.pdf")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: /^Next$/ })).toBeEnabled();
});

test("ATT-UI-LC-10 classifies gateway 502 after commit as UNKNOWN, reconciles server list, and blocks Next until dismissed", async () =>
{
    globalThis.XMLHttpRequest = FakeXMLHttpRequest as unknown as typeof XMLHttpRequest;
    vi.spyOn(requestApi, "create").mockResolvedValue(makeDraftDetail());
    const listSpy = vi.spyOn(requestApi, "listAttachments").mockResolvedValue({ items: [], pagination: makePage(0) });

    const user = userEvent.setup({ applyAccept: false });
    await advanceToStep4(user, false);

    const file = new File(["%PDF-1.4\n"], "gateway-502.pdf", { type: "application/pdf" });
    await user.upload(screen.getByLabelText("Attach supporting file"), file);
    await waitFor(() => expect(xhrInstances).toHaveLength(1));

    const committedDto = makeAttachment(1, "gateway-502.pdf", file.size);
    listSpy.mockResolvedValueOnce({ items: [committedDto], pagination: makePage(1) });

    await act(async () =>
    {
        xhrInstances[0]!.upload.onloadend?.();
        xhrInstances[0]!.status = 502;
        xhrInstances[0]!.statusText = "Bad Gateway";
        xhrInstances[0]!.responseText = "<html>Bad Gateway</html>";
        xhrInstances[0]!.onload?.();
    });

    const workingList = await screen.findByRole("list", { name: "Working attachments" });
    expect(within(workingList).getByText("gateway-502.pdf")).toBeVisible();
    expect(within(workingList).getByText("Uploaded")).toBeVisible();
    expect(screen.getByText("UNKNOWN")).toBeVisible();
    expect(screen.getByText(/a matching attachment was found on the server/i)).toBeVisible();
    expect(screen.getByRole("button", { name: "Verify status" })).toBeVisible();
    expect(screen.getByRole("button", { name: "Dismiss gateway-502.pdf" })).toBeVisible();
    expect(screen.queryByRole("button", { name: "Retry" })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: /^Next$/ })).toBeDisabled();

    await user.click(screen.getByRole("button", { name: "Dismiss gateway-502.pdf" }));
    expect(screen.queryByText("UNKNOWN")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: /^Next$/ })).toBeEnabled();
});

test("ATT-UI-LC-11 classifies HTTP 201 with malformed response body as UNKNOWN without offering Retry", async () =>
{
    globalThis.XMLHttpRequest = FakeXMLHttpRequest as unknown as typeof XMLHttpRequest;
    vi.spyOn(requestApi, "create").mockResolvedValue(makeDraftDetail());
    const listSpy = vi.spyOn(requestApi, "listAttachments").mockResolvedValue({ items: [], pagination: makePage(0) });

    const user = userEvent.setup({ applyAccept: false });
    await advanceToStep4(user, false);

    const file = new File(["%PDF-1.4\n"], "malformed-201.pdf", { type: "application/pdf" });
    await user.upload(screen.getByLabelText("Attach supporting file"), file);
    await waitFor(() => expect(xhrInstances).toHaveLength(1));

    const committedDto = makeAttachment(1, "malformed-201.pdf", file.size);
    listSpy.mockResolvedValueOnce({ items: [committedDto], pagination: makePage(1) });

    await act(async () =>
    {
        xhrInstances[0]!.upload.onloadend?.();
        xhrInstances[0]!.status = 201;
        xhrInstances[0]!.responseText = "{\"unexpected\":true}";
        xhrInstances[0]!.onload?.();
    });

    expect(await screen.findByText("UNKNOWN")).toBeVisible();
    expect(screen.getByRole("button", { name: "Verify status" })).toBeVisible();
    expect(screen.getByRole("button", { name: "Dismiss malformed-201.pdf" })).toBeVisible();
    expect(screen.queryByRole("button", { name: "Retry" })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: /^Next$/ })).toBeDisabled();
});

test("ATT-UI-LC-12 classifies definite 415 rejection as Error with Retry and does not lock Next", async () =>
{
    globalThis.XMLHttpRequest = FakeXMLHttpRequest as unknown as typeof XMLHttpRequest;
    vi.spyOn(requestApi, "create").mockResolvedValue(makeDraftDetail());
    vi.spyOn(requestApi, "listAttachments").mockResolvedValue({ items: [], pagination: makePage(0) });

    const user = userEvent.setup({ applyAccept: false });
    await advanceToStep4(user, false);

    const file = new File(["<svg/>"], "diagram.svg", { type: "image/svg+xml" });
    await user.upload(screen.getByLabelText("Attach supporting file"), file);
    await waitFor(() => expect(xhrInstances).toHaveLength(1));

    await act(async () =>
    {
        xhrInstances[0]!.upload.onloadend?.();
        xhrInstances[0]!.status = 415;
        xhrInstances[0]!.responseText = JSON.stringify({
            statusCode: 415,
            code: "UNSUPPORTED_MEDIA_TYPE",
            message: "Unsupported file type",
            error: "UNSUPPORTED_MEDIA_TYPE",
        });
        xhrInstances[0]!.onload?.();
    });

    expect(await screen.findByRole("alert")).toHaveTextContent(/Unsupported file type/i);
    expect(screen.getByRole("button", { name: "Retry" })).toBeVisible();
    expect(screen.getByRole("button", { name: "Dismiss diagram.svg" })).toBeVisible();
    expect(screen.queryByText("UNKNOWN")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Verify status" })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: /^Next$/ })).toBeEnabled();
});

test("ATT-UI-LC-13 does not auto-confirm UNKNOWN upload when another operation commits identical filename and size", async () =>
{
    globalThis.XMLHttpRequest = FakeXMLHttpRequest as unknown as typeof XMLHttpRequest;
    vi.spyOn(requestApi, "create").mockResolvedValue(makeDraftDetail());
    const listSpy = vi.spyOn(requestApi, "listAttachments").mockResolvedValue({ items: [], pagination: makePage(0) });

    const user = userEvent.setup({ applyAccept: false });
    await advanceToStep4(user, false);

    const file = new File(["%PDF-1.4\n"], "evidence.pdf", { type: "application/pdf" });
    await user.upload(screen.getByLabelText("Attach supporting file"), file);
    await waitFor(() => expect(xhrInstances).toHaveLength(1));

    const otherTabDto = makeAttachment(9, "evidence.pdf", file.size);
    listSpy.mockResolvedValueOnce({ items: [otherTabDto], pagination: makePage(1) });

    await act(async () =>
    {
        xhrInstances[0]!.upload.onloadend?.();
        xhrInstances[0]!.status = 504;
        xhrInstances[0]!.statusText = "Gateway Timeout";
        xhrInstances[0]!.onload?.();
    });

    const workingList = await screen.findByRole("list", { name: "Working attachments" });
    expect(within(workingList).getByText("evidence.pdf")).toBeVisible();
    expect(within(workingList).getByText("Uploaded")).toBeVisible();

    const pendingList = screen.getByRole("list", { name: "Pending file uploads" });
    expect(within(pendingList).getByText("evidence.pdf")).toBeVisible();
    expect(within(pendingList).getByText("UNKNOWN")).toBeVisible();
    expect(within(pendingList).getByText(/cannot be automatically confirmed/i)).toBeVisible();
    expect(screen.queryByRole("button", { name: "Retry" })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: /^Next$/ })).toBeDisabled();

    await user.click(screen.getByRole("button", { name: "Dismiss evidence.pdf" }));
    expect(screen.queryByRole("list", { name: "Pending file uploads" })).not.toBeInTheDocument();
    expect(within(workingList).getByText("evidence.pdf")).toBeVisible();
    expect(screen.getByRole("button", { name: /^Next$/ })).toBeEnabled();
});

test("ATT-UI-LC-14 matches sanitized server filename conservatively after ambiguous upload failure", async () =>
{
    globalThis.XMLHttpRequest = FakeXMLHttpRequest as unknown as typeof XMLHttpRequest;
    vi.spyOn(requestApi, "create").mockResolvedValue(makeDraftDetail());
    const listSpy = vi.spyOn(requestApi, "listAttachments").mockResolvedValue({ items: [], pagination: makePage(0) });

    const user = userEvent.setup({ applyAccept: false });
    await advanceToStep4(user, false);

    const file = new File(["%PDF-1.4\n"], "O'Brien's \"quote\".pdf", { type: "application/pdf" });
    await user.upload(screen.getByLabelText("Attach supporting file"), file);
    await waitFor(() => expect(xhrInstances).toHaveLength(1));

    const sanitizedServerDto = makeAttachment(1, "OBriens quote.pdf", file.size);
    listSpy.mockResolvedValueOnce({ items: [sanitizedServerDto], pagination: makePage(1) });

    await act(async () =>
    {
        xhrInstances[0]!.upload.onloadend?.();
        xhrInstances[0]!.status = 502;
        xhrInstances[0]!.statusText = "Bad Gateway";
        xhrInstances[0]!.onload?.();
    });

    const workingList = await screen.findByRole("list", { name: "Working attachments" });
    expect(within(workingList).getByText("OBriens quote.pdf")).toBeVisible();
    expect(within(workingList).getByText("Uploaded")).toBeVisible();
    expect(screen.getByText("UNKNOWN")).toBeVisible();
    expect(screen.getByText(/a matching attachment was found on the server/i)).toBeVisible();
    expect(screen.queryByText(/the server has not confirmed this upload yet/i)).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Verify status" })).toBeVisible();
    expect(screen.getByRole("button", { name: "Dismiss O'Brien's \"quote\".pdf" })).toBeVisible();
    expect(screen.queryByRole("button", { name: "Retry" })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: /^Next$/ })).toBeDisabled();
});


test("upload failure follows active language without restarting the upload", async () =>
{
    globalThis.XMLHttpRequest = FakeXMLHttpRequest as unknown as typeof XMLHttpRequest;
    const user = userEvent.setup({ applyAccept: false });
    render(<PreferencesProvider initialTheme="light" initialLanguage="en"><LanguageControl variant="full" /><WorkingAttachmentsUploader requestId={savedRequestId} workingRevisionId={workingRevId} attachments={[]} canEdit onUploaded={vi.fn()} onDeleted={vi.fn()} /></PreferencesProvider>);
    await user.upload(screen.getByLabelText("Attach supporting file"), new File(["bad"], "bad.bin", { type: "application/octet-stream" }));
    await waitFor(() => expect(xhrInstances).toHaveLength(1));
    await user.click(screen.getByRole("button", { name: "ไทย" }));
    await act(async () =>
    {
        xhrInstances[0]!.status = 413;
        xhrInstances[0]!.responseText = JSON.stringify({ statusCode: 413, code: "FILE_TOO_LARGE", message: "Server rejected file", error: "FILE_TOO_LARGE", requestId: "3c9c1f24-6d0e-4f6a-9d2b-5a7f0c8e4b31" });
        xhrInstances[0]!.onload?.();
    });
    expect(await screen.findByRole("alert")).toHaveTextContent("10 MB");
    expect(screen.getByRole("alert")).toHaveTextContent("รหัสอ้างอิง");
    await user.click(screen.getByRole("button", { name: "English" }));
    expect(screen.getByRole("alert")).toHaveTextContent("10 MB");
    expect(screen.getByRole("alert")).toHaveTextContent("Request ID");
    expect(xhrInstances).toHaveLength(1);
    await user.click(screen.getByRole("button", { name: "Retry" }));
    await waitFor(() => expect(xhrInstances).toHaveLength(2));
    await act(async () =>
    {
        xhrInstances[1]!.status = 201;
        xhrInstances[1]!.responseText = JSON.stringify(makeAttachment(1, "bad.bin", 3));
        xhrInstances[1]!.onload?.();
    });
    await waitFor(() => expect(screen.queryByRole("alert")).not.toBeInTheDocument());
});
