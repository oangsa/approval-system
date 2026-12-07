import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { afterAll, beforeAll, beforeEach, expect, test, vi } from "vitest";
import type { DelegationCandidate } from "@workflow/contracts";
import { ApiFailure } from "../../app/api/errors";
import { reviewerManagementApi } from "../../app/api/reviewerManagement";
import { PreferencesProvider, usePreferences } from "../../app/modules/preferences/preferencesContext";
import { DelegationsPage } from "../../app/modules/delegations/DelegationsPage";

const session = vi.hoisted(() => ({ generation: 1, user: { id: "10000000-0000-4000-8000-000000000001", roles: ["REVIEWER"] } }));
vi.mock("../../app/modules/auth/sessionContext", () => ({ useSession: () => session }));
vi.mock("../../app/api/reviewerManagement", () => ({ reviewerManagementApi: { create: vi.fn(), delegations: vi.fn() } }));
vi.mock("../../app/modules/delegations/ReviewerPicker", () => ({
    ReviewerPicker: ({ onChange, disabled }: { onChange(value: DelegationCandidate): void; disabled: boolean }) => <button type="button" disabled={disabled} onClick={() => onChange({ id: "10000000-0000-4000-8000-000000000002", displayName: "Reviewer" })}>Choose reviewer</button>,
}));
const show = Object.getOwnPropertyDescriptor(HTMLDialogElement.prototype, "showModal");
const close = Object.getOwnPropertyDescriptor(HTMLDialogElement.prototype, "close");
beforeAll(() =>
{
    Object.defineProperties(HTMLDialogElement.prototype, {
        showModal: { configurable: true, value: function (this: HTMLDialogElement)
        {
            this.open = true;
        } },
        close: { configurable: true, value: function (this: HTMLDialogElement)
        {
            this.open = false;
        } },
    });
});
afterAll(() =>
{
    if (show) Object.defineProperty(HTMLDialogElement.prototype, "showModal", show);
    else Reflect.deleteProperty(HTMLDialogElement.prototype, "showModal");
    if (close) Object.defineProperty(HTMLDialogElement.prototype, "close", close);
    else Reflect.deleteProperty(HTMLDialogElement.prototype, "close");
});
beforeEach(() =>
{
    vi.resetAllMocks();
    session.generation = 1;
    vi.mocked(reviewerManagementApi.delegations).mockResolvedValue({ items: [], pagination: { currentPage: 1, pageSize: 20, totalPages: 0, totalCount: 0, hasNext: false, hasPrevious: false } });
});
function fill()
{
    fireEvent.click(screen.getByRole("button", { name: "Choose reviewer" }));
    fireEvent.change(screen.getByLabelText("Starts at (Bangkok)"), { target: { value: "2099-12-01T09:30" } });
    fireEvent.change(screen.getByLabelText("Ends at (Bangkok)"), { target: { value: "2099-12-02T09:30" } });
}
function submit()
{
    fireEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Create delegation" }));
}
test("creation dialog retains the normalized payload and key after an ambiguous result", async () =>
{
    vi.mocked(reviewerManagementApi.create).mockRejectedValueOnce(new Error("Connection lost")).mockResolvedValueOnce({} as never);
    render(<MemoryRouter><DelegationsPage /></MemoryRouter>);
    fireEvent.click(screen.getByRole("button", { name: "Create delegation" }));
    fill();
    submit();
    await screen.findByText(/Retry to recover this same delegation creation/);
    expect(screen.getByLabelText("Starts at (Bangkok)")).toBeDisabled();
    fireEvent.click(screen.getByRole("button", { name: "Retry creation" }));
    await waitFor(() => expect(reviewerManagementApi.create).toHaveBeenCalledTimes(2));
    const calls = vi.mocked(reviewerManagementApi.create).mock.calls;
    expect(calls[0]).toEqual(calls[1]);
    expect(calls[0]![0]).toMatchObject({ startsAt: "2099-12-01T02:30:00.000Z", endsAt: "2099-12-02T02:30:00.000Z", scope: {} });
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    fireEvent.click(screen.getByRole("button", { name: "Create delegation" }));
    fill();
    submit();
    await waitFor(() => expect(reviewerManagementApi.create).toHaveBeenCalledTimes(3));
    expect(vi.mocked(reviewerManagementApi.create).mock.calls[2]![1]).not.toBe(calls[0]![1]);
});
test("account changes discard the pending creation and ignore its late completion", async () =>
{
    let resolve!: () => void;
    vi.mocked(reviewerManagementApi.create).mockImplementationOnce(() => new Promise((done) =>
    {
        resolve = () => done({} as never);
    }));
    const view = render(<MemoryRouter><DelegationsPage /></MemoryRouter>);
    fireEvent.click(screen.getByRole("button", { name: "Create delegation" }));
    fill();
    submit();
    session.generation++;
    view.rerender(<MemoryRouter><DelegationsPage /></MemoryRouter>);
    expect(screen.getByLabelText("Starts at (Bangkok)")).toHaveValue("");
    await act(async () => resolve());
    expect(screen.getByRole("dialog")).toBeVisible();
    fill();
    submit();
    await waitFor(() => expect(reviewerManagementApi.create).toHaveBeenCalledTimes(2));
    const calls = vi.mocked(reviewerManagementApi.create).mock.calls;
    expect(calls[1]![1]).not.toBe(calls[0]![1]);
    expect(calls[1]![2]).toBe(2);
});

function LanguageSwitch()
{
    const { language, setLanguage } = usePreferences();
    return <button type="button" onClick={() => setLanguage(language === "en" ? "th" : "en")}>Switch language</button>;
}

test("definite validation rejection permits corrected intentional submission with a fresh key", async () =>
{
    vi.mocked(reviewerManagementApi.create).mockRejectedValueOnce(new ApiFailure({ kind: "http", status: 422, code: "VALIDATION_ERROR", message: "Check delegation times", requestId: "delegation-support", details: [{ field: "endsAt", code: "REQUIRED", message: "Enter an end time" }] })).mockResolvedValueOnce({} as never);
    render(<PreferencesProvider initialLanguage="en" detectClientLanguage={false}><LanguageSwitch /><MemoryRouter><DelegationsPage /></MemoryRouter></PreferencesProvider>);
    fireEvent.click(screen.getByRole("button", { name: "Create delegation" }));
    fill();
    submit();
    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent("Request ID: delegation-support");
    fireEvent.click(screen.getByRole("button", { name: "Switch language" }));
    expect(alert).toHaveTextContent("รหัสอ้างอิง: delegation-support");
    expect(alert).toHaveTextContent("จำเป็นต้องกรอกข้อมูลในช่องนี้");
    expect(screen.getByLabelText("สิ้นสุดเมื่อ (กรุงเทพฯ)")).toHaveValue("2099-12-02T09:30");
    expect(within(screen.getByRole("dialog")).getByRole("button", { name: "สร้างการมอบหมาย" })).toBeEnabled();
    fireEvent.click(screen.getByRole("button", { name: "Switch language" }));
    expect(screen.getByLabelText("Ends at (Bangkok)")).toBeEnabled();
    fireEvent.change(screen.getByLabelText("Ends at (Bangkok)"), { target: { value: "2099-12-03T09:30" } });
    submit();
    await waitFor(() => expect(reviewerManagementApi.create).toHaveBeenCalledTimes(2));
    const calls = vi.mocked(reviewerManagementApi.create).mock.calls;
    expect(calls[1]![1]).not.toBe(calls[0]![1]);
    expect(calls[1]![0].endsAt).toBe("2099-12-03T02:30:00.000Z");
});
