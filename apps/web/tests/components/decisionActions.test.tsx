import { useState } from "react";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { expect, test, vi } from "vitest";
import type { ApprovalTask, DecisionResult } from "@workflow/contracts";
import { LanguageControl } from "../../app/components/preferences/LanguageControl";
import { PreferencesProvider } from "../../app/modules/preferences/preferencesContext";
import { DecisionActions, type DecisionReasons } from "../../app/modules/reviews/DecisionActions";
import { DecisionAttempt } from "../../app/services/decisionService";
import { refreshAfterDecision } from "../../app/services/approvalTaskService";
vi.mock("../../app/modules/auth/sessionContext", () => ({ useSession: () => ({ generation: 0 }) }));
vi.mock("../../app/modules/requests/AuditTimeline", () => ({ AuditTimeline: () => <p>Persisted decision history</p> }));
vi.mock("../../app/modules/reviews/DecisionDialog", () => ({ DecisionDialog: ({ onConfirm, onCancel, onReason, reason, error }: { onConfirm: () => void; onCancel: () => void; onReason: (value: string) => void; reason: string; error: string }) => <><textarea aria-label="Reason" value={reason} onChange={(event) => onReason(event.target.value)} /><button onClick={onCancel}>Cancel</button><button onClick={onConfirm}>Confirm approval</button>{error && <p role="alert">{error}</p>}</> }));
vi.mock("../../app/services/approvalTaskService", () => ({ refreshAfterDecision: vi.fn() }));
const task: ApprovalTask = { id: "task", slotId: "task", requestId: "request", cycleId: "cycle", revisionId: "revision", stageNumber: 1, assignedReviewer: { id: "reviewer", displayName: "Reviewer" }, status: "ACTIONABLE", dueAt: null, canCurrentUserDecide: true, version: 0 };
const accepted: DecisionResult = { taskId: "task", slotId: "task", decisionId: "decision", decision: "APPROVE", decidedBy: "reviewer", decidedAt: "2026-11-08T00:00:00Z", requestStatus: "PENDING", currentStageNumber: 1, requestVersion: 2, taskVersion: 1 };
test("success shows authoritative current stage even when current request read is no longer permitted", async () =>
{
    vi.spyOn(DecisionAttempt.prototype, "Submit").mockResolvedValue(accepted);
    vi.mocked(refreshAfterDecision).mockResolvedValue({ decision: accepted, detail: null, refreshFailed: false });
    render(<DecisionActions task={task} requestLabel="REQ-1" reasons={{}} onReason={vi.fn()} onReload={vi.fn()} onAccepted={vi.fn()} onUnavailable={vi.fn()} />);
    fireEvent.click(screen.getByRole("button", { name: "Approve" }));
    fireEvent.click(screen.getByRole("button", { name: "Confirm approval" }));
    expect(await screen.findByRole("status")).toHaveTextContent("Current stage: Stage 1");
});
test.each([403, 404])("permission denial %i closes the action and clears parent private content", async (status) =>
{
    const { ApiFailure } = await import("../../app/api/errors");
    vi.spyOn(DecisionAttempt.prototype, "Submit").mockRejectedValue(new ApiFailure({ kind: "http", status, message: "denied" }));
    const onUnavailable = vi.fn();
    render(<DecisionActions {...{ task, requestLabel: "REQ-1", reasons: {}, onReason: vi.fn(), onReload: vi.fn(), onAccepted: vi.fn(), onUnavailable }} />);
    fireEvent.click(screen.getByRole("button", { name: "Approve" }));
    fireEvent.click(screen.getByRole("button", { name: "Confirm approval" }));
    await waitFor(() => expect(onUnavailable).toHaveBeenCalledOnce());
    expect(screen.queryByRole("button", { name: "Confirm approval" })).not.toBeInTheDocument();
});

test.each([500, 503])("server decision error %i shows a safe copyable support ID", async (status) =>
{
    const { ApiFailure } = await import("../../app/api/errors");
    vi.spyOn(DecisionAttempt.prototype, "Submit").mockRejectedValue(new ApiFailure({ kind: "http", status, message: "private database failure", requestId: "support-id" }));
    render(<DecisionActions task={task} requestLabel="REQ-1" reasons={{}} onReason={vi.fn()} onReload={vi.fn()} onAccepted={vi.fn()} onUnavailable={vi.fn()} />);
    fireEvent.click(screen.getByRole("button", { name: "Approve" }));
    fireEvent.click(screen.getByRole("button", { name: "Confirm approval" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Support ID: support-id");
    expect(screen.queryByText("private database failure")).not.toBeInTheDocument();
});


test("decision failure follows language changes without repeating the action", async () =>
{
    const { ApiFailure } = await import("../../app/api/errors");
    const submit = vi.spyOn(DecisionAttempt.prototype, "Submit").mockRejectedValue(new ApiFailure({ kind: "http", status: 503, message: "SELECT private", requestId: "decision-123" }));
    render(<PreferencesProvider initialLanguage="en" detectClientLanguage={false}><LanguageControl /><DecisionActions task={task} requestLabel="REQ-1" reasons={{}} onReason={vi.fn()} onReload={vi.fn()} onAccepted={vi.fn()} onUnavailable={vi.fn()} /></PreferencesProvider>);
    fireEvent.click(screen.getByRole("button", { name: "Approve" }));
    fireEvent.click(screen.getByRole("button", { name: "Confirm approval" }));
    const alert = await screen.findByRole("alert");
    const english = alert.textContent;
    expect(english).toContain("decision-123");
    expect(english).not.toContain("SELECT private");
    fireEvent.click(screen.getByRole("button", { name: "ไทย" }));
    expect(alert.textContent).not.toBe(english);
    expect(alert).toHaveTextContent("decision-123");
    fireEvent.click(screen.getByRole("button", { name: "English" }));
    expect(alert.textContent).toBe(english);
    expect(submit).toHaveBeenCalledTimes(1);
});


test("pending decision failure uses current language and retries the unchanged action", async () =>
{
    const { ApiFailure } = await import("../../app/api/errors");
    let reject!: (reason: unknown) => void;
    const submit = vi.spyOn(DecisionAttempt.prototype, "Submit")
        .mockReturnValueOnce(new Promise((_, fail) =>
{
 reject = fail;
}))
        .mockRejectedValueOnce(new ApiFailure({ kind: "http", status: 503, message: "unavailable", requestId: "retry-id" }));
    render(<PreferencesProvider initialLanguage="en" detectClientLanguage={false}><LanguageControl /><DecisionActions task={task} requestLabel="REQ-1" reasons={{ APPROVE: "retained reason" }} onReason={vi.fn()} onReload={vi.fn()} onAccepted={vi.fn()} onUnavailable={vi.fn()} /></PreferencesProvider>);
    fireEvent.click(screen.getByRole("button", { name: "Approve" }));
    fireEvent.click(screen.getByRole("button", { name: "Confirm approval" }));
    fireEvent.click(screen.getByRole("button", { name: "ไทย" }));
    reject(new ApiFailure({ kind: "http", status: 503, message: "unavailable", requestId: "retry-id" }));
    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent("retry-id");
    expect(alert).not.toHaveTextContent("Service unavailable");
    fireEvent.click(screen.getByRole("button", { name: "Confirm approval" }));
    await waitFor(() => expect(submit).toHaveBeenCalledTimes(2));
    expect(submit.mock.calls[1]).toEqual(submit.mock.calls[0]);
});


test("a cancelled rejection reason stays separate from the approval note", () =>
{
    function Review()
    {
        const [reasons, setReasons] = useState<DecisionReasons>({});
        return <DecisionActions task={task} requestLabel="REQ-1" reasons={reasons} onReason={(reason, decision) => setReasons((current) => ({ ...current, [decision]: reason }))} onReload={vi.fn()} onAccepted={vi.fn()} onUnavailable={vi.fn()} />;
    }
    render(<Review />);
    fireEvent.click(screen.getByRole("button", { name: "Reject" }));
    fireEvent.change(screen.getByRole("textbox", { name: "Reason" }), { target: { value: "Cancelled rejection reason" } });
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    fireEvent.click(screen.getByRole("button", { name: "Reject" }));
    expect(screen.getByRole("textbox", { name: "Reason" })).toHaveValue("Cancelled rejection reason");
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    fireEvent.click(screen.getByRole("button", { name: "Approve" }));
    expect(screen.getByRole("textbox", { name: "Reason" })).toHaveValue("");
    fireEvent.change(screen.getByRole("textbox", { name: "Reason" }), { target: { value: "Approval note" } });
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    fireEvent.click(screen.getByRole("button", { name: "Reject" }));
    expect(screen.getByRole("textbox", { name: "Reason" })).toHaveValue("Cancelled rejection reason");
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    fireEvent.click(screen.getByRole("button", { name: "Approve" }));
    expect(screen.getByRole("textbox", { name: "Reason" })).toHaveValue("Approval note");
});
