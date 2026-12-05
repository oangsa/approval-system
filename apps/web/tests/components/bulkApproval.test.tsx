import { PreferencesProvider, usePreferences } from "../../app/modules/preferences/preferencesContext";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterAll, beforeAll, beforeEach, expect, test, vi } from "vitest";
import type { ApprovalTask, BulkDecisionResult } from "@workflow/contracts";
import { BulkApprovalPanel } from "../../app/modules/reviews/BulkApprovalPanel";
const mocks = vi.hoisted(() => ({ submit: vi.fn() }));
vi.mock("../../app/modules/auth/sessionContext", () => ({ useSession: () => ({ generation: 1 }) }));
vi.mock("../../app/services/reviewerManagementService", async (original) => ({ ...await original<typeof import("../../app/services/reviewerManagementService")>(), ReviewerMutationAttempt: class
{
 Bulk = mocks.submit;
} }));
const show = Object.getOwnPropertyDescriptor(HTMLDialogElement.prototype, "showModal"), close = Object.getOwnPropertyDescriptor(HTMLDialogElement.prototype, "close");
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
    if (show) Object.defineProperty(HTMLDialogElement.prototype, "showModal", show);
    if (close) Object.defineProperty(HTMLDialogElement.prototype, "close", close);
});
beforeEach(() =>
{
    mocks.submit.mockReset();
});
const task = { id: "10000000-0000-4000-8000-000000000001", slotId: "10000000-0000-4000-8000-000000000001", requestId: "10000000-0000-4000-8000-000000000003", cycleId: "10000000-0000-4000-8000-000000000004", revisionId: "10000000-0000-4000-8000-000000000005", stageNumber: 1, assignedReviewer: { id: "10000000-0000-4000-8000-000000000006", displayName: "Reviewer" }, status: "ACTIONABLE", dueAt: null, canCurrentUserDecide: true, version: 2 } satisfies ApprovalTask;
const other = { ...task, id: "10000000-0000-4000-8000-000000000002" };
const props = { tasks: [task, other], labels: { [task.id]: "REQ-1", [other.id]: "REQ-2" }, onComplete: vi.fn(), onRetry: vi.fn() };
test("RDB-UI-01 mixed results show exact failures and refreshed retry without global success", async () =>
{
    mocks.submit.mockResolvedValue({ succeeded: 1, failed: 1, results: [{ taskId: task.id, ok: true, result: { decision: "APPROVE" } }, { taskId: other.id, ok: false, error: { statusCode: 409, code: "APPROVAL_TASK_STALE", message: "Task changed" } }] });
    render(<PreferencesProvider initialLanguage="en" detectClientLanguage={false}><LanguageSwitch /><BulkApprovalPanel {...props} /></PreferencesProvider>);
    fireEvent.click(screen.getByRole("button", { name: "Approve selected" }));
    expect(screen.getByText("Approve 2 selected tasks?")).toBeVisible();
    fireEvent.click(screen.getByRole("button", { name: "Confirm bulk approval" }));
    expect(await screen.findByText("1 approved; 1 failed")).toBeVisible();
    expect(screen.getByText("This approval task has changed. Reload the task and try again. (APPROVAL_TASK_STALE)")).toBeVisible();
    fireEvent.click(screen.getByRole("button", { name: "Thai" }));
    expect(screen.getByRole("region", { name: "ผลการอนุมัติหลายรายการ" })).toHaveTextContent("APPROVAL_TASK_STALE");
    expect(screen.queryByText(/Task changed/)).not.toBeInTheDocument();
    expect(mocks.submit).toHaveBeenCalledWith({ items: [{ taskId: task.id, decision: "APPROVE", expectedVersion: 2 }, { taskId: other.id, decision: "APPROVE", expectedVersion: 2 }] }, 1);
    fireEvent.click(screen.getByRole("button", { name: "รีเฟรชรายการที่ไม่สำเร็จเพื่อลองอีกครั้ง" }));
    expect(props.onRetry).toHaveBeenCalledWith([other.id]);
});
test("RDB-UI-01 ambiguous failure retains confirmation for same accepted batch recovery", async () =>
{
    mocks.submit.mockRejectedValueOnce(new Error("Network loss")).mockResolvedValueOnce({ succeeded: 0, failed: 0, results: [] });
    const view = render(<BulkApprovalPanel {...props} />);
    fireEvent.click(screen.getByRole("button", { name: "Approve selected" }));
    fireEvent.click(screen.getByRole("button", { name: "Confirm bulk approval" }));
    view.rerender(<BulkApprovalPanel {...props} tasks={[]} labels={{}} />);
    expect(await screen.findByRole("alert")).toHaveTextContent("recover the original batch result");
    fireEvent.click(screen.getByRole("button", { name: "Confirm bulk approval" }));
    await waitFor(() => expect(mocks.submit).toHaveBeenCalledTimes(2));
    expect(await screen.findByText("0 approved; 0 failed")).toBeVisible();
});
test("RDB-UI-01 queue refresh retains confirmation and pending actions cannot double-submit", async () =>
{
    let resolve!: (result: BulkDecisionResult) => void;
    mocks.submit.mockImplementation(() => new Promise<BulkDecisionResult>((done) =>
{
 resolve = done;
}));
    const view = render(<BulkApprovalPanel {...props} />);
    fireEvent.click(screen.getByRole("button", { name: "Approve selected" }));
    view.rerender(<BulkApprovalPanel {...props} tasks={[]} labels={{}} />);
    expect(screen.getByRole("dialog")).toHaveTextContent("REQ-1");
    fireEvent.click(screen.getByRole("button", { name: "Confirm bulk approval" }));
    expect(screen.getByRole("button", { name: "Approving…" })).toBeDisabled();
    view.rerender(<BulkApprovalPanel {...props} tasks={[]} labels={{}} />);
    await act(async () => resolve({ results: [], succeeded: 0, failed: 0 }));
    expect(mocks.submit).toHaveBeenCalledTimes(1);
});

function LanguageSwitch()
{
    const { setLanguage } = usePreferences();
    return <button type="button" onClick={() => setLanguage("th")}>Thai</button>;
}
test("bulk approval switches language without losing its confirmation", () =>
{
    render(<PreferencesProvider initialLanguage="en" detectClientLanguage={false}><LanguageSwitch /><BulkApprovalPanel {...props} /></PreferencesProvider>);
    fireEvent.click(screen.getByRole("button", { name: "Approve selected" }));
    fireEvent.click(screen.getByRole("button", { name: "Thai" }));
    expect(screen.getByRole("dialog")).toHaveTextContent("อนุมัติงานที่เลือก 2 รายการหรือไม่?");
    expect(screen.getByRole("button", { name: "ยืนยันการอนุมัติหลายรายการ" })).toBeEnabled();
});
