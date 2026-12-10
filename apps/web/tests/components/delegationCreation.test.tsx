import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { Link, MemoryRouter, useLocation } from "react-router";
import { afterAll, beforeAll, beforeEach, expect, test, vi } from "vitest";
import type { DelegationCandidate, DelegationDTO } from "@workflow/contracts";
import { ApiFailure } from "../../app/api/errors";
import { reviewerManagementApi } from "../../app/api/reviewerManagement";
import { PreferencesProvider, usePreferences } from "../../app/modules/preferences/preferencesContext";
import { DelegationsPage } from "../../app/modules/delegations/DelegationsPage";

const session = vi.hoisted(() => ({ generation: 1, user: { id: "10000000-0000-4000-8000-000000000001", roles: ["REVIEWER"] } }));
vi.mock("../../app/modules/auth/sessionContext", () => ({ useSession: () => session }));
vi.mock("../../app/api/reviewerManagement", () => ({ reviewerManagementApi: { create: vi.fn(), delegations: vi.fn(), revoke: vi.fn() } }));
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

test.each([{ totalPages: 2, totalCount: 20, lastPage: 2 }, { totalPages: 0, totalCount: 0, lastPage: 1 }])(
    "revoking the last matching delegation returns to page $lastPage and preserves the query",
    async ({ totalPages, totalCount, lastPage }) =>
    {
        const item: DelegationDTO = {
            id: "10000000-0000-4000-8000-000000000003",
            originalReviewerId: session.user.id,
            delegateUserId: "10000000-0000-4000-8000-000000000002",
            startsAt: "2099-12-01T02:30:00.000Z",
            endsAt: "2099-12-02T02:30:00.000Z",
            status: "ACTIVE",
            scope: { taskIds: [] },
            version: 0,
        };
        const hasMatches = totalCount > 0;
        const afterRevoke = (currentPage: number) => ({
            items: hasMatches && currentPage === lastPage ? [{ ...item, originalReviewerId: item.delegateUserId, startsAt: "2099-12-01T03:30:00.000Z" }] : [],
            pagination: { currentPage, pageSize: 10, totalCount, totalPages, hasNext: false, hasPrevious: currentPage > 1 },
        });
        const match = vi.mocked(reviewerManagementApi.delegations);
        match.mockResolvedValueOnce({ items: [item], pagination: { currentPage: 3, pageSize: 10, totalCount: 21, totalPages: 3, hasNext: false, hasPrevious: true } })
            .mockImplementation(async (query) => afterRevoke(query.pageNumber));
        vi.mocked(reviewerManagementApi.revoke).mockResolvedValue({ ...item, version: 1, status: "REVOKED" });
        render(<MemoryRouter initialEntries={["/delegations?page=3&pageSize=10&status=ACTIVE&sort=endsAt+asc"]}><DelegationsPage /></MemoryRouter>);

        const table = await screen.findByRole("table");
        fireEvent.click(await within(table).findByRole("button", { name: "Revoke delegation" }));
        fireEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Confirm revoke" }));
        await waitFor(() => expect(match).toHaveBeenCalledTimes(3));
        expect(match.mock.calls.map(([query]) => query)).toEqual([3, 3, lastPage].map((pageNumber) => ({
            pageNumber, pageSize: 10, orderBy: "endsAt asc", search: [{ name: "status", condition: "EQUAL", value: "ACTIVE" }],
        })));
        expect(await screen.findByRole("button", { name: "Remove Active" })).toBeVisible();
        if (hasMatches) expect(await screen.findByRole("cell", { name: "Delegated to you" })).toBeVisible();
        else expect(await screen.findByText("No delegations found.")).toBeVisible();
        expect(match).toHaveBeenCalledTimes(3);
    },
);

function QueryLocation()
{
    return <output aria-label="Current query">{useLocation().search}</output>;
}

test("corrects an out-of-range page only once if matching delegations keep disappearing", async () =>
{
    const search = vi.mocked(reviewerManagementApi.delegations);
    search.mockImplementation(async ({ pageNumber, pageSize }) => ({
        items: [],
        pagination: {
            currentPage: pageNumber, pageSize,
            totalPages: pageNumber === 3 ? 2 : 1,
            totalCount: pageNumber === 3 ? 20 : 10,
            hasNext: false, hasPrevious: true,
        },
    }));
    render(<MemoryRouter initialEntries={["/delegations?page=3&pageSize=10&status=ACTIVE"]}>
        <DelegationsPage /><QueryLocation />
    </MemoryRouter>);

    expect(await screen.findByText("No delegations found.")).toBeVisible();
    expect(screen.getByLabelText("Current query")).toHaveTextContent("?page=2&pageSize=10&status=ACTIVE");
    expect(search.mock.calls.map(([query]) => query.pageNumber)).toEqual([3, 2]);
});

test.each(["page=0", "pageSize=101", "sort=invalid", "status=invalid", "status=", "status=ACTIVE&status=invalid", "page=1&page=2"])(
    "replaces %s with defaults for a directly opened URL",
    async (invalidParameter) =>
    {
        render(<MemoryRouter initialEntries={[`/delegations?${invalidParameter}`]}><DelegationsPage /><QueryLocation /></MemoryRouter>);

        expect(await screen.findByText("Invalid URL parameters. Valid delegation settings were restored.")).toBeVisible();
        expect(screen.getByLabelText("Current query")).toBeEmptyDOMElement();
        expect(reviewerManagementApi.delegations).toHaveBeenCalledExactlyOnceWith(
            { pageNumber: 1, pageSize: 20, orderBy: "startsAt desc", search: [] }, expect.any(AbortSignal), 1,
        );
        expect(await screen.findByText("No delegations found.")).toBeVisible();
    },
);

test("restores previous values for invalid parameters and keeps valid changes", async () =>
{
    vi.mocked(reviewerManagementApi.delegations).mockImplementation(async ({ pageSize }) => ({
        items: [], pagination: { currentPage: 1, pageSize, totalPages: 0, totalCount: 0, hasNext: false, hasPrevious: false },
    }));
    render(<MemoryRouter initialEntries={["/delegations?pageSize=25&status=ACTIVE&sort=endsAt+asc"]}>
        <DelegationsPage /><QueryLocation />
        <Link to="/delegations?pageSize=101&status=invalid&sort=startsAt+asc">Open edited URL</Link>
    </MemoryRouter>);
    await screen.findByText("No delegations found.");
    vi.mocked(reviewerManagementApi.delegations).mockClear();
    fireEvent.click(screen.getByRole("link", { name: "Open edited URL" }));

    expect(await screen.findByText("Invalid URL parameters. Valid delegation settings were restored.")).toBeVisible();
    expect(screen.getByLabelText("Current query")).toHaveTextContent("?pageSize=25&status=ACTIVE&sort=startsAt+asc");
    expect(reviewerManagementApi.delegations).toHaveBeenCalledExactlyOnceWith({
        pageNumber: 1, pageSize: 25, orderBy: "startsAt asc", search: [{ name: "status", condition: "EQUAL", value: "ACTIVE" }],
    }, expect.any(AbortSignal), 1);
    expect(await screen.findByLabelText("Rows per page")).toHaveValue("25");
    fireEvent.click(screen.getByRole("button", { name: "Dismiss notice" }));
    expect(screen.queryByText("Invalid URL parameters. Valid delegation settings were restored.")).not.toBeInTheDocument();
});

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
    expect(alert).toHaveTextContent("โปรดกรอกข้อมูลในช่องนี้");
    expect(screen.getByLabelText("วันและเวลาสิ้นสุด (กรุงเทพฯ)")).toHaveValue("2099-12-02T09:30");
    expect(within(screen.getByRole("dialog")).getByRole("button", { name: "มอบหมายงานแทน" })).toBeEnabled();
    fireEvent.click(screen.getByRole("button", { name: "Switch language" }));
    expect(screen.getByLabelText("Ends at (Bangkok)")).toBeEnabled();
    fireEvent.change(screen.getByLabelText("Ends at (Bangkok)"), { target: { value: "2099-12-03T09:30" } });
    submit();
    await waitFor(() => expect(reviewerManagementApi.create).toHaveBeenCalledTimes(2));
    const calls = vi.mocked(reviewerManagementApi.create).mock.calls;
    expect(calls[1]![1]).not.toBe(calls[0]![1]);
    expect(calls[1]![0].endsAt).toBe("2099-12-03T02:30:00.000Z");
});
