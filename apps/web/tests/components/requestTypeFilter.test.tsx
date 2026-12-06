import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import type { PublishedRequestType } from "@workflow/contracts";
import { ApiFailure } from "../../app/api/errors";
import { LanguageControl } from "../../app/components/preferences/LanguageControl";
import { PreferencesProvider } from "../../app/modules/preferences/preferencesContext";
import { RequestTypeFilter } from "../../app/modules/requests/RequestTypeFilter";
import { searchRequestTypes } from "../../app/services/requestService";

vi.mock("../../app/services/requestService", () => ({ searchRequestTypes: vi.fn() }));
beforeEach(() => vi.resetAllMocks());
afterEach(() =>
{
    document.cookie = "workflow_lang=; Path=/; Max-Age=0";
});
const type: PublishedRequestType = { id: "11111111-1111-4111-8111-111111111111", code: "OPS", name: { en: "Operations" }, versionId: "22222222-2222-4222-8222-222222222222", versionNumber: 1, isEnabled: true, supportsLineItems: false, monetary: false, fields: [], publishedAt: "2026-11-01T00:00:00Z" };
const page = { items: [type], pagination: { currentPage: 1, pageSize: 20, totalPages: 2, totalCount: 21, hasPrevious: false, hasNext: true } };

test("type selection uses server pages and preserves missing selected identity until cleared", async () =>
{
    vi.mocked(searchRequestTypes).mockResolvedValue(page);
    const change = vi.fn();
    render(<RequestTypeFilter value="unavailable" generation={4} onChange={change} />);
    expect(searchRequestTypes).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Request type Selected request type" }));
    expect(await screen.findByRole("button", { name: "Operations (OPS)" })).toBeVisible();
    expect(searchRequestTypes).toHaveBeenLastCalledWith("", 1, expect.any(AbortSignal), 4);
    fireEvent.click(screen.getByRole("button", { name: "Next types" }));
    await waitFor(() => expect(searchRequestTypes).toHaveBeenLastCalledWith("", 2, expect.any(AbortSignal), 4));
    await new Promise((resolve) => setTimeout(resolve, 350));
    expect(searchRequestTypes).toHaveBeenCalledTimes(2);
    expect(searchRequestTypes).toHaveBeenLastCalledWith("", 2, expect.any(AbortSignal), 4);
    fireEvent.click(await screen.findByRole("button", { name: "Operations (OPS)" }));
    expect(change).toHaveBeenLastCalledWith(type.id);
    fireEvent.click(screen.getByRole("button", { name: "Clear request type" }));
    expect(change).toHaveBeenLastCalledWith("");
});

test("closed and superseded lookup responses are ignored; errors remain retryable", async () =>
{
    const pending: { signal: AbortSignal; resolve: (result: typeof page) => void }[] = [];
    vi.mocked(searchRequestTypes).mockImplementation((_term, _page, signal) => new Promise((resolve) => pending.push({ signal, resolve })));
    const view = render(<RequestTypeFilter value="" generation={1} onChange={vi.fn()} />);
    fireEvent.click(screen.getByRole("button", { name: "Request type All request types" }));
    await waitFor(() => expect(pending).toHaveLength(1));
    view.rerender(<RequestTypeFilter value="" generation={2} onChange={vi.fn()} />);
    await waitFor(() => expect(pending).toHaveLength(2));
    expect(pending[0]!.signal.aborted).toBe(true);
    await act(async () => pending[0]!.resolve(page));
    expect(screen.queryByText("Operations")).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Request type All request types" }));
    expect(pending[1]!.signal.aborted).toBe(true);
    vi.mocked(searchRequestTypes).mockRejectedValueOnce(new Error("network"));
    fireEvent.click(screen.getByRole("button", { name: "Request type All request types" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Could not load request types.");
    vi.mocked(searchRequestTypes).mockResolvedValueOnce(page);
    fireEvent.click(screen.getByRole("button", { name: "Retry request types" }));
    expect(await screen.findByRole("button", { name: "Operations (OPS)" })).toBeVisible();
});

test("I17-ERR-01/07/09: 503 shows safe message and requestId, translates without refetch, and clears on retry", async () =>
{
    const requestId = "filter-503-request-id";
    vi.mocked(searchRequestTypes)
        .mockRejectedValueOnce(new ApiFailure({ kind: "http", status: 503, code: "SERVICE_UNAVAILABLE", message: "SELECT * FROM request_types WHERE internal = 1", requestId }))
        .mockResolvedValueOnce(page);
    render(
        <PreferencesProvider initialLanguage="en" detectClientLanguage={false}>
            <LanguageControl />
            <RequestTypeFilter value="" generation={1} onChange={vi.fn()} />
        </PreferencesProvider>,
    );
    fireEvent.click(screen.getByRole("button", { name: "Request type All request types" }));
    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent("The service is temporarily unavailable. Try again.");
    expect(alert).toHaveTextContent(`Request ID: ${requestId}`);
    expect(screen.getByText(requestId)).toHaveClass("select-all");
    expect(alert).not.toHaveTextContent("SELECT * FROM");

    fireEvent.click(screen.getByRole("button", { name: "ไทย" }));
    expect(alert).toHaveTextContent("บริการไม่พร้อมใช้งานชั่วคราว กรุณาลองใหม่อีกครั้ง");
    expect(alert).toHaveTextContent(`รหัสอ้างอิง: ${requestId}`);
    expect(searchRequestTypes).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByRole("button", { name: "English" }));
    expect(alert).toHaveTextContent("The service is temporarily unavailable. Try again.");
    expect(alert).toHaveTextContent(`Request ID: ${requestId}`);
    expect(searchRequestTypes).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByRole("button", { name: "Retry request types" }));
    expect(await screen.findByRole("button", { name: "Operations (OPS)" })).toBeVisible();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    expect(screen.queryByText(requestId)).not.toBeInTheDocument();
    expect(searchRequestTypes).toHaveBeenCalledTimes(2);
});

test("I17-ERR-08: network error shows safe fallback without Request ID label", async () =>
{
    vi.mocked(searchRequestTypes).mockRejectedValueOnce(new Error("ECONNREFUSED 127.0.0.1:5432"));
    render(
        <PreferencesProvider initialLanguage="en" detectClientLanguage={false}>
            <RequestTypeFilter value="" generation={1} onChange={vi.fn()} />
        </PreferencesProvider>,
    );
    fireEvent.click(screen.getByRole("button", { name: "Request type All request types" }));
    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent("Could not load request types.");
    expect(alert).not.toHaveTextContent("ECONNREFUSED");
    expect(alert).not.toHaveTextContent(/Request ID:|รหัสอ้างอิง:/);
});

test("I17-ERR-10: generation change while 503 pending aborts signal and ignores late 503 rejection", async () =>
{
    const pending: { signal: AbortSignal; reject: (reason: unknown) => void; resolve: (result: typeof page) => void }[] = [];
    vi.mocked(searchRequestTypes).mockImplementation((_term, _page, signal) => new Promise((resolve, reject) => pending.push({ signal, resolve, reject })));
    const view = render(
        <PreferencesProvider initialLanguage="en" detectClientLanguage={false}>
            <RequestTypeFilter value="" generation={1} onChange={vi.fn()} />
        </PreferencesProvider>,
    );
    fireEvent.click(screen.getByRole("button", { name: "Request type All request types" }));
    await waitFor(() => expect(pending).toHaveLength(1));
    view.rerender(
        <PreferencesProvider initialLanguage="en" detectClientLanguage={false}>
            <RequestTypeFilter value="" generation={2} onChange={vi.fn()} />
        </PreferencesProvider>,
    );
    await waitFor(() => expect(pending).toHaveLength(2));
    expect(pending[0]!.signal.aborted).toBe(true);
    await act(async () => pending[0]!.reject(new ApiFailure({ kind: "http", status: 503, code: "SERVICE_UNAVAILABLE", message: "late", requestId: "late-503-id" })));
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    expect(screen.queryByText("late-503-id")).not.toBeInTheDocument();
    await act(async () => pending[1]!.resolve(page));
    expect(await screen.findByRole("button", { name: "Operations (OPS)" })).toBeVisible();
});
