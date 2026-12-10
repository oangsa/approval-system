import { DecisionAttempt } from "../../app/services/decisionService";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router";
import { beforeEach, expect, test, vi } from "vitest";
import { ApiFailure } from "../../app/api/errors";
import { LanguageControl } from "../../app/components/preferences/LanguageControl";
import { PreferencesProvider } from "../../app/modules/preferences/preferencesContext";
import { ReviewTaskPage } from "../../app/modules/reviews/ReviewTaskPage";
import { readApprovalTaskResult, refreshAfterDecision } from "../../app/services/approvalTaskService";
import type { ApprovalTask, DecisionRequest, DecisionResult, PublishedRequestType, RequestDetail } from "@workflow/contracts";

const sessionState = vi.hoisted(() => ({
    value: { status: "authenticated", user: { id: "reviewer", roles: ["REVIEWER"] }, generation: 0 } as {
        status: string;
        user: { id: string; roles: string[] } | null;
        generation: number;
    },
}));

vi.mock("../../app/modules/requests/AuditTimeline", () => ({ AuditTimeline: () => <section>Persisted history</section> }));
vi.mock("../../app/modules/reviews/DecisionDialog", () => ({
    DecisionDialog: ({ decision, reason, onReason, onConfirm, onCancel }: { decision: DecisionRequest["decision"]; reason: string; onReason: (value: string) => void; onConfirm: () => void; onCancel: () => void }) => (
        <div>
            <input aria-label="Decision reason" value={reason} onChange={(event) => onReason(event.target.value)} />
            <button onClick={onConfirm}>{decision === "REJECT" ? "Confirm rejection" : "Confirm approval"}</button>
            <button onClick={onCancel}>Cancel decision</button>
        </div>
    ),
}));
vi.mock("../../app/services/approvalTaskService", () => ({ readApprovalTaskResult: vi.fn(), refreshAfterDecision: vi.fn() }));
vi.mock("../../app/modules/auth/sessionContext", () => ({ useSession: () => sessionState.value }));

beforeEach(() =>
{
    sessionState.value = { status: "authenticated", user: { id: "reviewer", roles: ["REVIEWER"] }, generation: 0 };
    vi.clearAllMocks();
    vi.restoreAllMocks();
});
function taskFixture()
{
    const id = "7bb91ef4-5982-405f-8bd5-61b5c3cf410b";
    const task: ApprovalTask = { id, slotId: id, requestId: id, cycleId: id, revisionId: id, stageNumber: 1, assignedReviewer: { id, displayName: "Reviewer" }, status: "ACTIONABLE", dueAt: null, canCurrentUserDecide: true, version: 1 };
    const definition: PublishedRequestType = { id, code: "OPS", name: { en: "Operations" }, versionId: id, versionNumber: 1, isEnabled: true, supportsLineItems: false, monetary: false, publishedAt: "2026-11-06T00:00:00Z", fields: [] };
    const detail: RequestDetail = {
        id, typeId: id, typeCode: "OPS", title: "Saved request", justification: "Reason", priority: "MEDIUM", status: "PENDING", requestNumber: "REQ-00000001",
        requester: { id, email: "owner@example.test", displayName: "Owner", roles: ["REQUESTER"], isActive: true, department: null }, department: null,
        revisionNumber: 1, currentCycleId: id, createdAt: "2026-11-06T00:00:00Z", updatedAt: "2026-11-06T00:00:00Z", submittedAt: "2026-11-06T00:00:00Z", version: 1,
        workingRevision: null, submittedRevision: { id, revisionNumber: 1, formDefinitionVersionId: id, fields: {}, lineItems: [], amount: null, currency: null, submittedAt: "2026-11-06T00:00:00Z", submittedBy: id },
        currentStageNumber: 1, currentApprovers: [
            { slotId: id, stageNumber: 1, reviewer: { id, displayName: "Reviewer" }, status: "ACTIONABLE" },
            { slotId: "8bb91ef4-5982-405f-8bd5-61b5c3cf410b", stageNumber: 1, reviewer: { id, displayName: "Other" }, status: "APPROVED" },
            { slotId: "9bb91ef4-5982-405f-8bd5-61b5c3cf410b", stageNumber: 2, reviewer: { id, displayName: "Future" }, status: "WAITING" },
        ], availableActions: [],
    };
    return { task, detail, definition, revision: null };
}
test("shows progress for the current and waiting stages", async () =>
{
    vi.mocked(readApprovalTaskResult).mockResolvedValueOnce(taskFixture());
    render(<MemoryRouter initialEntries={["/reviews/task"]}><Routes><Route path="/reviews/:taskId" element={<ReviewTaskPage />} /></Routes></MemoryRouter>);
    expect(await screen.findByText("All approvers must approve · 1 of 2 approved; 1 remaining")).toBeVisible();
});
test("denial shows a safe state without request content", async () =>
{
    vi.mocked(readApprovalTaskResult).mockRejectedValueOnce(new Error("private reason"));
    render(<MemoryRouter initialEntries={["/reviews/task"]}><Routes><Route path="/reviews/:taskId" element={<ReviewTaskPage />} /></Routes></MemoryRouter>);
    await waitFor(() => expect(screen.getByRole("alert")).toHaveTextContent("This task is unavailable."));
    expect(screen.queryByText("private reason")).not.toBeInTheDocument();
    expect(screen.queryByText("Saved request")).not.toBeInTheDocument();
    expect(screen.queryByText(/Request ID:/)).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Retry|Reload task/ })).not.toBeInTheDocument();
});

test.each([401, 403, 404, 422])("shows a safe terminal state after %i", async (status) =>
{
    vi.mocked(readApprovalTaskResult).mockRejectedValueOnce(new ApiFailure({ kind: "http", status, message: "private error", requestId: "private-id" }));
    render(<MemoryRouter initialEntries={["/reviews/task"]}><Routes><Route path="/reviews/:taskId" element={<ReviewTaskPage />} /></Routes></MemoryRouter>);
    expect(await screen.findByRole("alert")).toHaveTextContent("This task is unavailable.");
    expect(screen.queryByText("private error")).not.toBeInTheDocument();
    expect(screen.queryByText("Saved request")).not.toBeInTheDocument();
    expect(screen.queryByText(/Request ID:|private-id/)).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Retry|Reload task/ })).not.toBeInTheDocument();
});

test("retries a network failure without showing a support ID", async () =>
{
    vi.mocked(readApprovalTaskResult).mockRejectedValueOnce(new ApiFailure({ kind: "network", message: "private error", requestId: "private-id" })).mockResolvedValueOnce(taskFixture());
    render(<MemoryRouter initialEntries={["/reviews/task"]}><Routes><Route path="/reviews/:taskId" element={<ReviewTaskPage />} /></Routes></MemoryRouter>);
    expect(await screen.findByRole("alert")).toHaveTextContent("Could not load this task. Please try again.");
    expect(screen.queryByText(/Request ID:|private-id|private error/)).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Retry" }));
    expect(await screen.findByText("All approvers must approve · 1 of 2 approved; 1 remaining")).toBeVisible();
});

test.each([500, 503])("shows safe support ID and retries after %i", async (status) =>
{
    const requestId = "7bb91ef4-5982-405f-8bd5-61b5c3cf410b";
    vi.mocked(readApprovalTaskResult).mockRejectedValueOnce(new ApiFailure({ kind: "http", status, message: "private error", requestId })).mockResolvedValueOnce(taskFixture());
    render(<MemoryRouter initialEntries={["/reviews/task"]}><Routes><Route path="/reviews/:taskId" element={<ReviewTaskPage />} /></Routes></MemoryRouter>);
    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent("Could not load this task. Please try again.");
    expect(alert).toHaveTextContent(`Request ID: ${requestId}`);
    expect(screen.getByText(`Request ID: ${requestId}`)).toHaveClass("select-text");
    expect(alert).not.toHaveTextContent("private error");
    fireEvent.click(screen.getByRole("button", { name: "Retry" }));
    expect(await screen.findByText("All approvers must approve · 1 of 2 approved; 1 remaining")).toBeVisible();
    expect(readApprovalTaskResult).toHaveBeenCalledTimes(2);
});
test("reloads a stale task without showing private content", async () =>
{
    const fixture = taskFixture();
    vi.mocked(readApprovalTaskResult).mockResolvedValueOnce({ ...fixture, detail: { ...fixture.detail, currentStageNumber: 2 } }).mockResolvedValueOnce(fixture);
    render(<MemoryRouter initialEntries={["/reviews/task"]}><Routes><Route path="/reviews/:taskId" element={<ReviewTaskPage />} /></Routes></MemoryRouter>);
    expect(await screen.findByRole("alert")).toHaveTextContent("This task is unavailable.");
    expect(screen.queryByRole("region", { name: "Task summary" })).not.toBeInTheDocument();
    expect(screen.queryByText("Saved request")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Retry" })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Reload task" }));
    expect(await screen.findByText("All approvers must approve · 1 of 2 approved; 1 remaining")).toBeVisible();
});

test.each([403, 404])("a decision %i clears previously loaded private content", async (status) =>
{
    vi.mocked(readApprovalTaskResult).mockResolvedValueOnce(taskFixture());
    vi.spyOn(DecisionAttempt.prototype, "Submit").mockRejectedValue(new ApiFailure({ kind: "http", status, message: "denied" }));
    render(<MemoryRouter initialEntries={["/reviews/task"]}><Routes><Route path="/reviews/:taskId" element={<ReviewTaskPage />} /></Routes></MemoryRouter>);
    await screen.findByText("Saved request");
    fireEvent.click(screen.getByRole("button", { name: "Approve" }));
    fireEvent.click(screen.getByRole("button", { name: "Confirm approval" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("unavailable");
    expect(screen.queryByText("Saved request")).not.toBeInTheDocument();
    expect(screen.queryByRole("region", { name: "Task summary" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Confirm approval" })).not.toBeInTheDocument();
});
test("handled task shows read-only history without current request content or actions", async () =>
{
    vi.mocked(readApprovalTaskResult).mockResolvedValueOnce({ task: { ...taskFixture().task, status: "APPROVED", canCurrentUserDecide: false }, detail: null, definition: null, revision: taskFixture().detail.submittedRevision! });
    render(<MemoryRouter initialEntries={["/reviews/task"]}><Routes><Route path="/reviews/:taskId" element={<ReviewTaskPage />} /></Routes></MemoryRouter>);
    expect(await screen.findByRole("region", { name: "Handled task" })).toHaveTextContent("Read-only handled task");
    expect(screen.getByText("Persisted history")).toBeVisible();
    expect(screen.queryByText("Saved request")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Approve" })).not.toBeInTheDocument();
});

test("blocked stage completion reloads the unchanged actionable task and permits rejection", async () =>
{
    const fixture = taskFixture();
    vi.mocked(readApprovalTaskResult).mockResolvedValue(fixture);
    vi.spyOn(DecisionAttempt.prototype, "Submit").mockRejectedValue(new ApiFailure({ kind: "http", status: 409, code: "INVALID_REQUEST_TRANSITION", message: "Transition unavailable" }));
    render(<MemoryRouter initialEntries={["/reviews/task"]}><Routes><Route path="/reviews/:taskId" element={<ReviewTaskPage />} /></Routes></MemoryRouter>);
    fireEvent.click(await screen.findByRole("button", { name: "Approve" }));
    fireEvent.click(screen.getByRole("button", { name: "Confirm approval" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Reload before deciding again");
    expect(screen.queryByRole("button", { name: "Reject" })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Reload task" }));
    expect(await screen.findByRole("button", { name: "Reject" })).toBeEnabled();
    expect(readApprovalTaskResult).toHaveBeenCalledTimes(2);
    fireEvent.click(screen.getByRole("button", { name: "Reject" }));
    expect(screen.getByRole("button", { name: "Confirm rejection" })).toBeVisible();
});


test("Thai review task falls back to English configured type name", async () =>
{
    vi.mocked(readApprovalTaskResult).mockResolvedValueOnce(taskFixture());
    render(<PreferencesProvider initialLanguage="th" detectClientLanguage={false}><MemoryRouter initialEntries={["/reviews/task"]}><Routes><Route path="/reviews/:taskId" element={<ReviewTaskPage />} /></Routes></MemoryRouter></PreferencesProvider>);
    expect(await screen.findByText("Operations")).toBeVisible();
    expect(screen.getByRole("heading", { name: "งานอนุมัติ" })).toBeVisible();
});

test("IR-08A: switching UI language does not refetch task or unmount DecisionActions and typed reason", async () =>
{
    vi.mocked(readApprovalTaskResult).mockResolvedValueOnce(taskFixture());
    render(
        <PreferencesProvider initialLanguage="en" detectClientLanguage={false}>
            <LanguageControl />
            <MemoryRouter initialEntries={["/reviews/task"]}>
                <Routes>
                    <Route path="/reviews/:taskId" element={<ReviewTaskPage />} />
                </Routes>
            </MemoryRouter>
        </PreferencesProvider>,
    );
    await screen.findByText("Saved request");
    fireEvent.click(screen.getByRole("button", { name: "Approve" }));
    fireEvent.change(screen.getByLabelText("Decision reason"), { target: { value: "Looks good" } });

    fireEvent.click(screen.getByRole("button", { name: "ไทย" }));
    expect(screen.getByRole("heading", { name: "งานอนุมัติ" })).toBeVisible();
    expect(screen.getByRole("region", { name: "บันทึกผลการพิจารณา" })).toBeVisible();
    expect(screen.getByLabelText("Decision reason")).toHaveValue("Looks good");

    fireEvent.click(screen.getByRole("button", { name: "English" }));
    expect(screen.getByRole("heading", { name: "Review task" })).toBeVisible();
    expect(screen.getByRole("region", { name: "Decision actions" })).toBeVisible();
    expect(screen.getByLabelText("Decision reason")).toHaveValue("Looks good");
    expect(readApprovalTaskResult).toHaveBeenCalledTimes(1);
});

test("IR-08B: 503 task-load failure translates error alert on language change without refetching", async () =>
{
    const requestId = "7bb91ef4-5982-405f-8bd5-61b5c3cf410b";
    vi.mocked(readApprovalTaskResult).mockRejectedValueOnce(new ApiFailure({ kind: "http", status: 503, message: "service unavailable", requestId }));
    render(
        <PreferencesProvider initialLanguage="en" detectClientLanguage={false}>
            <LanguageControl />
            <MemoryRouter initialEntries={["/reviews/task"]}>
                <Routes>
                    <Route path="/reviews/:taskId" element={<ReviewTaskPage />} />
                </Routes>
            </MemoryRouter>
        </PreferencesProvider>,
    );
    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent("Could not load this task. Please try again.");
    expect(alert).toHaveTextContent(`Request ID: ${requestId}`);

    fireEvent.click(screen.getByRole("button", { name: "ไทย" }));
    expect(alert).toHaveTextContent("โหลดงานนี้ไม่สำเร็จ โปรดลองอีกครั้ง");
    expect(alert).toHaveTextContent(`รหัสอ้างอิง: ${requestId}`);
    expect(readApprovalTaskResult).toHaveBeenCalledTimes(1);
});

test("IR-08C: recorded APPROVE confirmation stays visible and translates on language switch without refetching", async () =>
{
    const fixture = taskFixture();
    const decisionResult: DecisionResult = {
        taskId: fixture.task.id,
        slotId: fixture.task.slotId,
        decisionId: fixture.task.id,
        decision: "APPROVE",
        decidedBy: fixture.task.assignedReviewer.id,
        decidedAt: "2026-11-06T01:00:00Z",
        requestStatus: "APPROVED",
        currentStageNumber: null,
        requestVersion: 2,
        taskVersion: 2,
    };
    vi.mocked(readApprovalTaskResult).mockResolvedValueOnce(fixture);
    vi.spyOn(DecisionAttempt.prototype, "Submit").mockResolvedValueOnce(decisionResult);
    vi.mocked(refreshAfterDecision).mockResolvedValueOnce({
        decision: decisionResult,
        detail: { ...fixture.detail, status: "APPROVED", currentStageNumber: null },
        refreshFailed: false,
    });
    render(
        <PreferencesProvider initialLanguage="en" detectClientLanguage={false}>
            <LanguageControl />
            <MemoryRouter initialEntries={["/reviews/task"]}>
                <Routes>
                    <Route path="/reviews/:taskId" element={<ReviewTaskPage />} />
                </Routes>
            </MemoryRouter>
        </PreferencesProvider>,
    );
    await screen.findByText("Saved request");
    fireEvent.click(screen.getByRole("button", { name: "Approve" }));
    fireEvent.click(screen.getByRole("button", { name: "Confirm approval" }));

    const status = await screen.findByRole("status");
    expect(status).toHaveTextContent("Decision recorded. Request status: Approved.");

    fireEvent.click(screen.getByRole("button", { name: "ไทย" }));
    expect(status).toHaveTextContent("บันทึกผลการพิจารณาแล้ว สถานะคำขอ: อนุมัติแล้ว");
    expect(status).toHaveTextContent("ไม่มีขั้นตอนที่กำลังดำเนินการ");
    expect(screen.queryByRole("region", { name: "สรุปงาน" })).not.toBeInTheDocument();
    expect(readApprovalTaskResult).toHaveBeenCalledTimes(1);
});

test("IR-08D: explicit reload after 409 stale task executes readApprovalTaskResult a second time", async () =>
{
    const fixture = taskFixture();
    vi.mocked(readApprovalTaskResult).mockResolvedValueOnce(fixture).mockResolvedValueOnce(fixture);
    vi.spyOn(DecisionAttempt.prototype, "Submit").mockRejectedValueOnce(new ApiFailure({ kind: "http", status: 409, code: "INVALID_REQUEST_TRANSITION", message: "Transition unavailable" }));
    render(
        <PreferencesProvider initialLanguage="en" detectClientLanguage={false}>
            <LanguageControl />
            <MemoryRouter initialEntries={["/reviews/task"]}>
                <Routes>
                    <Route path="/reviews/:taskId" element={<ReviewTaskPage />} />
                </Routes>
            </MemoryRouter>
        </PreferencesProvider>,
    );
    fireEvent.click(await screen.findByRole("button", { name: "Approve" }));
    fireEvent.click(screen.getByRole("button", { name: "Confirm approval" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Reload before deciding again");

    fireEvent.click(screen.getByRole("button", { name: "Reload task" }));
    expect(await screen.findByRole("button", { name: "Approve" })).toBeEnabled();
    expect(readApprovalTaskResult).toHaveBeenCalledTimes(2);
});

test("IR-08E: switching session identity clears old task data immediately before new fetch resolves", async () =>
{
    vi.mocked(readApprovalTaskResult)
        .mockResolvedValueOnce(taskFixture())
        .mockImplementationOnce(() => new Promise(() => undefined));
    const tree = () => (
        <PreferencesProvider initialLanguage="en" detectClientLanguage={false}>
            <LanguageControl />
            <MemoryRouter initialEntries={["/reviews/task"]}>
                <Routes>
                    <Route path="/reviews/:taskId" element={<ReviewTaskPage />} />
                </Routes>
            </MemoryRouter>
        </PreferencesProvider>
    );
    const { rerender } = render(tree());
    expect(await screen.findByText("Saved request")).toBeVisible();

    sessionState.value = { status: "authenticated", user: { id: "reviewer-2", roles: ["REVIEWER"] }, generation: 1 };
    rerender(tree());

    expect(screen.queryByText("Saved request")).not.toBeInTheDocument();
    expect(screen.getByRole("status")).toHaveTextContent("Loading task…");
});

test("IR-08F: locale change while decision submission is pending avoids duplicate mutation and renders Thai outcome", async () =>
{
    const fixture = taskFixture();
    const decisionResult: DecisionResult = {
        taskId: fixture.task.id,
        slotId: fixture.task.slotId,
        decisionId: fixture.task.id,
        decision: "APPROVE",
        decidedBy: fixture.task.assignedReviewer.id,
        decidedAt: "2026-11-06T01:00:00Z",
        requestStatus: "APPROVED",
        currentStageNumber: null,
        requestVersion: 2,
        taskVersion: 2,
    };
    let resolveSubmit!: (value: DecisionResult) => void;
    const submitSpy = vi.spyOn(DecisionAttempt.prototype, "Submit").mockImplementationOnce(
        () => new Promise<DecisionResult>((resolve) =>
        {
            resolveSubmit = resolve;
        }),
    );
    vi.mocked(readApprovalTaskResult).mockResolvedValueOnce(fixture);
    vi.mocked(refreshAfterDecision).mockResolvedValueOnce({
        decision: decisionResult,
        detail: { ...fixture.detail, status: "APPROVED", currentStageNumber: null },
        refreshFailed: false,
    });
    render(
        <PreferencesProvider initialLanguage="en" detectClientLanguage={false}>
            <LanguageControl />
            <MemoryRouter initialEntries={["/reviews/task"]}>
                <Routes>
                    <Route path="/reviews/:taskId" element={<ReviewTaskPage />} />
                </Routes>
            </MemoryRouter>
        </PreferencesProvider>,
    );
    await screen.findByText("Saved request");
    fireEvent.click(screen.getByRole("button", { name: "Approve" }));
    fireEvent.click(screen.getByRole("button", { name: "Confirm approval" }));
    expect(submitSpy).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByRole("button", { name: "ไทย" }));
    expect(submitSpy).toHaveBeenCalledTimes(1);

    await act(async () =>
    {
        resolveSubmit(decisionResult);
    });

    expect(await screen.findByRole("status")).toHaveTextContent("บันทึกผลการพิจารณาแล้ว");
    expect(submitSpy).toHaveBeenCalledTimes(1);
    expect(readApprovalTaskResult).toHaveBeenCalledTimes(1);
});

test("a stale rejection reason survives reload and opening another decision", async () =>
{
    const fixture = taskFixture();
    vi.mocked(readApprovalTaskResult)
        .mockResolvedValueOnce(fixture)
        .mockResolvedValueOnce({ ...fixture, task: { ...fixture.task, version: 2 } });
    const submit = vi.spyOn(DecisionAttempt.prototype, "Submit").mockRejectedValueOnce(new ApiFailure({
        kind: "http", status: 409, code: "APPROVAL_TASK_STALE", message: "Task changed",
    }));
    render(<MemoryRouter initialEntries={["/reviews/task"]}><Routes><Route path="/reviews/:taskId" element={<ReviewTaskPage />} /></Routes></MemoryRouter>);

    fireEvent.click(await screen.findByRole("button", { name: "Reject" }));
    fireEvent.change(screen.getByLabelText("Decision reason"), { target: { value: "Please retain this rejection rationale." } });
    fireEvent.click(screen.getByRole("button", { name: "Confirm rejection" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Please retain this rejection rationale.");
    fireEvent.click(screen.getByRole("button", { name: "Reload task" }));

    fireEvent.click(await screen.findByRole("button", { name: "Approve" }));
    expect(screen.getByLabelText("Decision reason")).toHaveValue("");
    fireEvent.change(screen.getByLabelText("Decision reason"), { target: { value: "A separate approval note." } });
    fireEvent.click(screen.getByRole("button", { name: "Cancel decision" }));
    fireEvent.click(screen.getByRole("button", { name: "Reject" }));
    expect(screen.getByLabelText("Decision reason")).toHaveValue("Please retain this rejection rationale.");
    expect(submit).toHaveBeenCalledTimes(1);
});
