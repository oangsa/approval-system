import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { http as mockHttp, HttpResponse } from "msw";
import { MemoryRouter, useNavigate } from "react-router";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import type { ReportSearch } from "@workflow/contracts";
import { ApiFailure } from "../../app/api/errors";
import { reportingApi } from "../../app/api/reporting";
import { beginSession, currentGeneration, endSession } from "../../app/api/tokenStore";
import { LanguageControl } from "../../app/components/preferences/LanguageControl";
import { PreferencesProvider } from "../../app/modules/preferences/preferencesContext";
import { ReportsPage } from "../../app/modules/reports/ReportsPage";
import { server } from "../helpers/server";

const session = vi.hoisted(() => ({ generation: 0, user: { id: "owner", department: null as { id: string; name: string } | null } }));
vi.mock("../../app/modules/auth/sessionContext", () => ({ useSession: () => session }));

beforeEach(() =>
{
    session.generation = currentGeneration();
    session.user = { id: "owner", department: null };
});

afterEach(() =>
{
    vi.restoreAllMocks();
    session.generation = currentGeneration();
    session.user = { id: "owner", department: null };
});

const pagination = { currentPage: 1, pageSize: 20, totalPages: 1, totalCount: 1, hasPrevious: false, hasNext: false };
test("renders server aggregates and filters to an authorized department", async () =>
{
    const search = vi.spyOn(reportingApi, "search").mockResolvedValue({ items: [{ dimension: "DEPARTMENT", key: "7bb91ef4-5982-405f-8bd5-61b5c3cf410b", label: "Finance", count: 3 }], pagination });
    render(<MemoryRouter initialEntries={["/reports?dimension=DEPARTMENT"]}><ReportsPage /></MemoryRouter>);
    expect(await screen.findByText("Finance", { selector: "td" })).toBeVisible();
    fireEvent.click(within(screen.getByRole("table")).getByRole("button", { name: "Filter to this department" }));
    await waitFor(() => expect(search).toHaveBeenLastCalledWith(expect.objectContaining({ search: [{ name: "departmentId", condition: "EQUAL", value: "7bb91ef4-5982-405f-8bd5-61b5c3cf410b" }] }), expect.any(AbortSignal), 0, undefined));
    expect(screen.getByText(/Selected department/)).toBeVisible();
});
test("shows request failure rather than empty data", async () =>
{
    vi.spyOn(reportingApi, "search").mockRejectedValue(new Error("failure"));
    render(<MemoryRouter><ReportsPage /></MemoryRouter>);
    expect(await screen.findByRole("alert")).toHaveTextContent("Could not load reports.");
    expect(screen.getByRole("button", { name: "Retry" })).toBeVisible();
    expect(screen.queryByText("No report data available.")).not.toBeInTheDocument();
});

test("UI-19 exports current normalized query as PDF, revokes object URL, and preserves active filters and table", async () =>
{
    vi.stubEnv("VITE_API_BASE_URL", "http://localhost/api");
    beginSession("report-jwt");
    session.generation = currentGeneration();

    const pagedPagination = { currentPage: 2, pageSize: 10, totalPages: 3, totalCount: 25, hasPrevious: true, hasNext: true };
    let capturedSearchPayload: ReportSearch | null = null;
    let capturedPdfPayload: ReportSearch | null = null;
    let capturedAuth: string | null = null;

    server.use(
        mockHttp.post("http://localhost/api/v1/reports/requests/search", async ({ request }) =>
        {
            capturedSearchPayload = (await request.json()) as ReportSearch;
            return HttpResponse.json(
                [{ dimension: "TYPE", key: "7bb91ef4-5982-405f-8bd5-61b5c3cf410b", label: "Operations", count: 7 }],
                { headers: { "X-Pagination": JSON.stringify(pagedPagination) } },
            );
        }),
        mockHttp.post("http://localhost/api/v1/reports/requests/pdf", async ({ request }) =>
        {
            capturedAuth = request.headers.get("authorization");
            capturedPdfPayload = (await request.json()) as ReportSearch;
            return new HttpResponse(new Uint8Array([0x25, 0x50, 0x44, 0x46, 0x2d, 0x31, 0x2e, 0x34]), {
                status: 200,
                headers: {
                    "Content-Type": "application/pdf",
                    "Content-Disposition": 'attachment; filename="requests-report-type-page-2.pdf"',
                },
            });
        }),
    );

    const createObjectUrl = vi.spyOn(URL, "createObjectURL").mockReturnValue("blob:http://localhost/report-page-2");
    const revokeObjectUrl = vi.spyOn(URL, "revokeObjectURL").mockImplementation(() => undefined);
    let downloadedName = "";
    let downloadedHref = "";
    const anchorClick = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function (this: HTMLAnchorElement)
    {
        downloadedName = this.download;
        downloadedHref = this.href;
    });

    render(
        <MemoryRouter initialEntries={["/reports?dimension=TYPE&status=APPROVED&statusCondition=NOTEQUAL&createdFrom=2026-11-01&createdTo=2026-11-10&search=ops&sort=count+desc&page=2&pageSize=10"]}>
            <ReportsPage />
        </MemoryRouter>,
    );

    expect(await screen.findByText("Operations", { selector: "td" })).toBeVisible();
    const downloadButton = screen.getByRole("button", { name: "Download current page as PDF" });
    expect(downloadButton).toBeEnabled();

    fireEvent.click(downloadButton);

    await waitFor(() => expect(anchorClick).toHaveBeenCalledTimes(1));
    expect(capturedAuth).toBe("Bearer report-jwt");
    expect(capturedPdfPayload).toEqual(capturedSearchPayload);
    expect(capturedPdfPayload).toEqual({
        dimension: "TYPE",
        pageNumber: 2,
        pageSize: 10,
        orderBy: "count desc",
        search: [
            { name: "status", condition: "NOTEQUAL", value: "APPROVED" },
            { name: "createdAt", condition: "GREATEROREQUAL", value: new Date("2026-11-01T00:00:00+07:00").toISOString() },
            { name: "createdAt", condition: "LESSER", value: new Date(new Date("2026-11-10T00:00:00+07:00").valueOf() + 86400000).toISOString() },
        ],
        searchTerm: { name: "label", value: "ops" },
    });
    expect(createObjectUrl).toHaveBeenCalledTimes(1);
    expect(downloadedHref).toBe("blob:http://localhost/report-page-2");
    expect(downloadedName).toBe("requests-report-type-page-2.pdf");
    expect(revokeObjectUrl).toHaveBeenCalledWith("blob:http://localhost/report-page-2");
    expect(screen.getByText("Operations", { selector: "td" })).toBeVisible();
    expect(screen.getByText("25 results")).toBeVisible();
    expect(screen.getByText("Page 2 of 3")).toBeVisible();
    endSession();
});

test("UI-19 prevents duplicate PDF export clicks while busy and announces status", async () =>
{
    let releasePdf!: () => void;
    vi.spyOn(reportingApi, "search").mockResolvedValue({
        items: [{ dimension: "STATUS", key: "PENDING", label: "Pending approval", count: 4 }],
        pagination,
    });
    const exportPdf = vi.spyOn(reportingApi, "exportPdf").mockImplementation(() => new Promise<void>((resolve) =>
    {
        releasePdf = resolve;
    }));

    render(<MemoryRouter initialEntries={["/reports"]}><ReportsPage /></MemoryRouter>);
    expect(await screen.findByText("Pending approval", { selector: "td" })).toBeVisible();

    const downloadButton = screen.getByRole("button", { name: "Download current page as PDF" });
    fireEvent.click(downloadButton);
    fireEvent.click(downloadButton);

    expect(exportPdf).toHaveBeenCalledTimes(1);
    expect(downloadButton).toBeDisabled();
    expect(downloadButton).toHaveAttribute("aria-busy", "true");
    expect(screen.getByRole("status")).toHaveTextContent("Generating PDF…");

    await act(async () =>
    {
        releasePdf();
    });

    await waitFor(() => expect(downloadButton).toBeEnabled());
    expect(downloadButton).not.toHaveAttribute("aria-busy");
    expect(screen.queryByText("Generating PDF…")).not.toBeInTheDocument();
});

test("UI-19 retains filters and loaded table on PDF error with Support ID and recovers on retry", async () =>
{
    vi.spyOn(reportingApi, "search").mockResolvedValue({
        items: [{ dimension: "STATUS", key: "APPROVED", label: "Approved", count: 9 }],
        pagination,
    });
    const exportPdf = vi.spyOn(reportingApi, "exportPdf")
        .mockRejectedValueOnce(new ApiFailure({
            kind: "http",
            status: 500,
            code: "INTERNAL_ERROR",
            message: "PDF renderer crashed",
            requestId: "req-pdf-500",
        }))
        .mockResolvedValueOnce(undefined);

    render(<MemoryRouter initialEntries={["/reports?status=APPROVED&search=App"]}><ReportsPage /></MemoryRouter>);
    expect(await screen.findByText("Approved", { selector: "td" })).toBeVisible();
    expect(screen.getByText("Label: App")).toBeVisible();

    fireEvent.click(screen.getByRole("button", { name: "Download current page as PDF" }));

    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent("The service encountered an unexpected error. Try again.");
    expect(alert).toHaveTextContent("Support ID: req-pdf-500");
    expect(screen.getByText("Approved", { selector: "td" })).toBeVisible();
    expect(screen.getByText("Label: App")).toBeVisible();
    expect(screen.getByRole("button", { name: "Download current page as PDF" })).toBeEnabled();

    fireEvent.click(screen.getByRole("button", { name: "Retry PDF download" }));
    await waitFor(() => expect(exportPdf).toHaveBeenCalledTimes(2));
    await waitFor(() => expect(screen.queryByRole("alert")).not.toBeInTheDocument());
    expect(screen.getByText("Approved", { selector: "td" })).toBeVisible();
});

test("UI-19 allows downloading after returning to an aborted filter scope", async () =>
{
    vi.spyOn(reportingApi, "search").mockResolvedValue({ items: [{ dimension: "STATUS", key: "DRAFT", label: "Draft", count: 2 }], pagination });
    let rejectFirst!: (error: unknown) => void;
    let resolveSecond!: () => void;
    const exportPdf = vi.spyOn(reportingApi, "exportPdf")
        .mockImplementationOnce(() => new Promise<void>((_resolve, reject) =>
        {
            rejectFirst = reject;
        }))
        .mockImplementationOnce(() => new Promise<void>((resolve) =>
        {
            resolveSecond = resolve;
        }));
    function BackButton()
    {
        const navigate = useNavigate();
        return <button type="button" onClick={() => navigate(-1)}>Back</button>;
    }
    render(<MemoryRouter initialEntries={["/reports?dimension=STATUS"]}><BackButton /><ReportsPage /></MemoryRouter>);
    await screen.findByText("Draft", { selector: "td" });
    const button = screen.getByRole("button", { name: "Download current page as PDF" });
    fireEvent.click(button);
    expect(button).toBeDisabled();
    fireEvent.change(screen.getByLabelText("Sort"), { target: { value: "count desc" } });
    fireEvent.click(screen.getByRole("button", { name: "Back" }));
    await waitFor(() => expect(button).toBeEnabled());
    fireEvent.click(button);
    expect(exportPdf).toHaveBeenCalledTimes(2);
    await act(async () =>
    {
        rejectFirst(new Error("stale failure"));
    });
    expect(button).toBeDisabled();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    await act(async () =>
    {
        resolveSecond();
    });
    expect(button).toBeEnabled();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
});

test("UI-19 aborts and discards in-flight PDF export when filters or session generation change", async () =>
{
    vi.spyOn(reportingApi, "search").mockResolvedValue({
        items: [{ dimension: "STATUS", key: "DRAFT", label: "Draft", count: 2 }],
        pagination,
    });

    const signals: (AbortSignal | undefined)[] = [];
    let rejectFirst!: (error: unknown) => void;
    let resolveSecond!: () => void;
    const exportPdf = vi.spyOn(reportingApi, "exportPdf")
        .mockImplementationOnce((_query, options) =>
        {
            signals.push(options?.signal);
            return new Promise<void>((_resolve, reject) =>
            {
                rejectFirst = reject;
            });
        })
        .mockImplementationOnce((_query, options) =>
        {
            signals.push(options?.signal);
            return new Promise<void>((resolve) =>
            {
                resolveSecond = resolve;
            });
        });

    const view = render(<MemoryRouter initialEntries={["/reports?dimension=STATUS"]}><ReportsPage /></MemoryRouter>);
    expect(await screen.findByText("Draft", { selector: "td" })).toBeVisible();

    fireEvent.click(screen.getByRole("button", { name: "Download current page as PDF" }));
    expect(exportPdf).toHaveBeenCalledTimes(1);
    expect(signals[0]?.aborted).toBe(false);

    fireEvent.change(screen.getByLabelText("Sort"), { target: { value: "count desc" } });
    expect(signals[0]?.aborted).toBe(true);
    await act(async () =>
    {
        rejectFirst(new ApiFailure({ kind: "http", status: 500, code: "INTERNAL_ERROR", message: "Stale failure", requestId: "stale-id" }));
    });
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();

    expect(await screen.findByText("Draft", { selector: "td" })).toBeVisible();
    fireEvent.click(screen.getByRole("button", { name: "Download current page as PDF" }));
    expect(exportPdf).toHaveBeenCalledTimes(2);
    expect(signals[1]?.aborted).toBe(false);

    session.generation = 5;
    session.user = { id: "next-user", department: null };
    view.rerender(<MemoryRouter initialEntries={["/reports?dimension=STATUS&sort=count+desc"]}><ReportsPage /></MemoryRouter>);

    expect(signals[1]?.aborted).toBe(true);
    await act(async () =>
    {
        resolveSecond();
    });
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
});


test("Thai report filters and safe PDF error retain the current view", async () =>
{
    HTMLDialogElement.prototype.showModal = function ()
    {
        this.setAttribute("open", "");
    };
    HTMLDialogElement.prototype.close = function ()
    {
        this.removeAttribute("open");
    };
    vi.spyOn(reportingApi, "search").mockResolvedValue({ items: [], pagination });
    vi.spyOn(reportingApi, "exportPdf").mockRejectedValue(new ApiFailure({ kind: "http", status: 500, code: "INTERNAL_ERROR", message: "SELECT secret FROM users", requestId: "safe-id" }));
    render(<PreferencesProvider initialLanguage="th" detectClientLanguage={false}><MemoryRouter><ReportsPage /></MemoryRouter></PreferencesProvider>);
    fireEvent.click(screen.getByRole("button", { name: "ตัวกรอง" }));
    expect(screen.getByRole("dialog", { name: "ตัวกรองรายงาน" })).toBeVisible();
    fireEvent.click(screen.getByRole("button", { name: "ยกเลิก" }));
    await waitFor(() => expect(screen.getByRole("button", { name: "ดาวน์โหลดหน้านี้เป็น PDF" })).toBeEnabled());
    fireEvent.click(screen.getByRole("button", { name: "ดาวน์โหลดหน้านี้เป็น PDF" }));
    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent("safe-id");
    expect(alert).not.toHaveTextContent("SELECT secret");
});


test("report labels and filter accessibility switch languages without changing the export query", async () =>
{
    const search = vi.spyOn(reportingApi, "search").mockResolvedValue({ items: [
        { dimension: "OUTCOME", key: "APPROVED", label: "APPROVED", count: 3 },
        { dimension: "DEPARTMENT", key: "UNASSIGNED", label: "No department", count: 2 },
        { dimension: "DEPARTMENT", key: "actual", label: "Finance", count: 1 },
        { dimension: "TYPE", key: "fallback-type", label: "Fallback", count: 1 },
    ], pagination });
    const exportPdf = vi.spyOn(reportingApi, "exportPdf").mockResolvedValue(undefined);
    render(<PreferencesProvider initialLanguage="en" detectClientLanguage={false}><MemoryRouter initialEntries={["/reports?dimension=OUTCOME&status=APPROVED&departmentId=ISNULL&createdFrom=2026-11-01"]}><LanguageControl /><ReportsPage /></MemoryRouter></PreferencesProvider>);
    expect(await screen.findByText("No department", { selector: "td" })).toBeVisible();
    expect(screen.getByText("Approved", { selector: "td" })).toBeVisible();
    expect(screen.getByRole("button", { name: /Remove Created from: 2026-11-01/ })).toBeVisible();
    fireEvent.click(screen.getByRole("button", { name: "ไทย" }));
    expect(screen.getByText("อนุมัติแล้ว", { selector: "td" })).toBeVisible();
    expect(screen.getByText("ไม่ได้ระบุแผนก", { selector: "td" })).toBeVisible();
    expect(screen.getByText("Finance", { selector: "td" })).toBeVisible();
    expect(screen.getByText("Fallback", { selector: "td" })).toBeVisible();
    expect(screen.getByRole("button", { name: /นำ วันที่สร้างตั้งแต่: 2026-11-01 ออก/ })).toBeVisible();
    expect(screen.getByRole("button", { name: "นำ ไม่ได้ระบุแผนก ออก" })).toBeVisible();
    fireEvent.click(screen.getByRole("button", { name: "ดาวน์โหลดหน้านี้เป็น PDF" }));
    const expectedQuery = search.mock.calls[0]?.[0];
    expect(expectedQuery).toBeDefined();
    expect(exportPdf).toHaveBeenCalledWith(expectedQuery, expect.anything());
    fireEvent.click(screen.getByRole("button", { name: "English" }));
    expect(screen.getByText("Approved", { selector: "td" })).toBeVisible();
});

test("UI-21-RPT preserves invalid dates, localizes feedback and applies corrected filters", async () =>
{
    HTMLDialogElement.prototype.showModal = function ()
    {
        this.setAttribute("open", "");
    };
    HTMLDialogElement.prototype.close = function ()
    {
        this.removeAttribute("open");
    };
    const search = vi.spyOn(reportingApi, "search").mockResolvedValue({ items: [], pagination });
    render(<PreferencesProvider initialLanguage="en" detectClientLanguage={false}><MemoryRouter><LanguageControl /><ReportsPage /></MemoryRouter></PreferencesProvider>);
    await waitFor(() => expect(search).toHaveBeenCalledTimes(1));
    fireEvent.click(screen.getByRole("button", { name: "Filters" }));
    const from = screen.getByLabelText("Created from (Bangkok)");
    const to = screen.getByLabelText("Created through (Bangkok)");
    fireEvent.change(from, { target: { value: "2026-11-10" } });
    fireEvent.change(to, { target: { value: "2026-11-01" } });
    fireEvent.click(screen.getByRole("button", { name: "Apply filters" }));
    const alert = screen.getByRole("alert");
    expect(from).toHaveAttribute("aria-invalid", "true");
    expect(to).toHaveAttribute("aria-invalid", "true");
    expect(from).toHaveAttribute("aria-describedby", alert.id);
    expect(to).toHaveAttribute("aria-describedby", alert.id);
    await waitFor(() => expect(from).toHaveFocus());
    fireEvent.click(screen.getByRole("button", { name: "ไทย" }));
    expect(alert).not.toHaveTextContent("Start date must be on or before end date.");
    expect(from).toHaveValue("2026-11-10");
    expect(to).toHaveValue("2026-11-01");
    expect(search).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByRole("button", { name: "English" }));
    expect(alert).toHaveTextContent("Start date must be on or before end date.");
    fireEvent.change(to, { target: { value: "2026-11-11" } });
    fireEvent.click(screen.getByRole("button", { name: "Apply filters" }));
    await waitFor(() => expect(search).toHaveBeenCalledTimes(2));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
});

test("UI-19-FILTER displays status operators without altering the query", async () =>
{
    const search = vi.spyOn(reportingApi, "search").mockResolvedValue({ items: [], pagination });
    const view = render(<MemoryRouter initialEntries={["/reports?status=APPROVED&statusCondition=NOTEQUAL"]}><ReportsPage /></MemoryRouter>);
    await waitFor(() => expect(search).toHaveBeenCalledTimes(1));
    expect(screen.getByLabelText("Applied filters")).toHaveTextContent("Status: Is not Approved");
    expect(search.mock.calls[0]?.[0].search).toContainEqual({ name: "status", condition: "NOTEQUAL", value: "APPROVED" });
    view.unmount();
    render(<MemoryRouter initialEntries={["/reports?status=APPROVED"]}><ReportsPage /></MemoryRouter>);
    expect(screen.getByLabelText("Applied filters")).toHaveTextContent("Status: Is Approved");
});


test("export waits for the current report attempt", async () =>
{
    let resolveReport!: (value: Awaited<ReturnType<typeof reportingApi.search>>) => void;
    vi.spyOn(reportingApi, "search").mockReturnValue(new Promise((resolve) =>
{
 resolveReport = resolve;
}));
    const exportPdf = vi.spyOn(reportingApi, "exportPdf").mockResolvedValue();
    render(<MemoryRouter><ReportsPage /></MemoryRouter>);
    const download = screen.getByRole("button", { name: "Download current page as PDF" });
    expect(download).toBeDisabled();
    fireEvent.click(download);
    expect(exportPdf).not.toHaveBeenCalled();
    await act(async () => resolveReport({ items: [], pagination: { ...pagination, totalCount: 0, totalPages: 0 } }));
    expect(download).toBeEnabled();
});


test("export waits through report failure, retry, refresh and filter changes", async () =>
{
    let resolveReport!: (value: Awaited<ReturnType<typeof reportingApi.search>>) => void;
    const pending = () => new Promise<Awaited<ReturnType<typeof reportingApi.search>>>((resolve) =>
{
 resolveReport = resolve;
});
    vi.spyOn(reportingApi, "search").mockRejectedValueOnce(new Error("failed")).mockImplementation(() => pending());
    const exportPdf = vi.spyOn(reportingApi, "exportPdf").mockResolvedValue();
    render(<MemoryRouter><ReportsPage /></MemoryRouter>);
    const download = screen.getByRole("button", { name: "Download current page as PDF" });
    await screen.findByRole("alert");
    expect(download).toBeDisabled();
    fireEvent.click(screen.getByRole("button", { name: "Retry" }));
    expect(download).toBeDisabled();
    await act(async () => resolveReport({ items: [], pagination }));
    expect(download).toBeEnabled();
    fireEvent.click(screen.getByRole("button", { name: "Refresh report" }));
    expect(download).toBeDisabled();
    await act(async () => resolveReport({ items: [], pagination }));
    expect(download).toBeEnabled();
    fireEvent.change(screen.getByLabelText("Group by"), { target: { value: "TYPE" } });
    expect(download).toBeDisabled();
    expect(exportPdf).not.toHaveBeenCalled();
    await act(async () => resolveReport({ items: [], pagination }));
    expect(download).toBeEnabled();
});


test("returning to a previously loaded scope waits for its new request", async () =>
{
    vi.spyOn(reportingApi, "search").mockResolvedValueOnce({ items: [], pagination }).mockImplementation(() => new Promise(() => undefined));
    render(<MemoryRouter initialEntries={["/reports?dimension=STATUS"]}><ReportsPage /></MemoryRouter>);
    const download = screen.getByRole("button", { name: "Download current page as PDF" });
    await waitFor(() => expect(download).toBeEnabled());
    fireEvent.change(screen.getByLabelText("Group by"), { target: { value: "TYPE" } });
    expect(download).toBeDisabled();
    fireEvent.change(screen.getByLabelText("Group by"), { target: { value: "STATUS" } });
    expect(download).toBeDisabled();
});


test("out-of-range recovery waits for the corrected page before exporting", async () =>
{
    Object.assign(session.user, { roles: [] });
    let resolveCorrected!: (value: Awaited<ReturnType<typeof reportingApi.search>>) => void;
    const search = vi.spyOn(reportingApi, "search").mockResolvedValueOnce({ items: [], pagination: { ...pagination, currentPage: 8, totalPages: 3, totalCount: 41 } }).mockReturnValueOnce(new Promise((resolve) =>
    {
        resolveCorrected = resolve;
    }));
    const exportPdf = vi.spyOn(reportingApi, "exportPdf").mockResolvedValue();
    render(<MemoryRouter initialEntries={["/reports?page=8"]}><ReportsPage /></MemoryRouter>);
    const button = screen.getByRole("button", { name: "Download current page as PDF" });
    await waitFor(() => expect(search).toHaveBeenCalledTimes(2));
    expect(button).toBeDisabled();
    fireEvent.click(button);
    expect(exportPdf).not.toHaveBeenCalled();
    await act(async () => resolveCorrected({ items: [], pagination: { ...pagination, currentPage: 3, totalPages: 3, totalCount: 41 } }));
    expect(button).toBeEnabled();
    fireEvent.click(button);
    expect(exportPdf).toHaveBeenCalledWith(expect.objectContaining({ pageNumber: 3 }), expect.anything());
});

test("IR-N01 wraps 200-character unbroken English and Thai search chips without altering serialized report queries", async () =>
{
    const longEnglish = "A".repeat(200);
    const longThai = "ก".repeat(200);
    const search = vi.spyOn(reportingApi, "search").mockResolvedValue({ items: [], pagination });

    render(
        <PreferencesProvider initialLanguage="en" detectClientLanguage={false}>
            <MemoryRouter initialEntries={["/reports"]}>
                <LanguageControl />
                <ReportsPage />
            </MemoryRouter>
        </PreferencesProvider>,
    );

    await waitFor(() => expect(search).toHaveBeenCalledTimes(1));

    fireEvent.change(screen.getByLabelText("Search labels"), { target: { value: longEnglish } });
    fireEvent.click(screen.getByRole("button", { name: "Search" }));

    await waitFor(() => expect(search).toHaveBeenCalledTimes(2));
    expect(search).toHaveBeenLastCalledWith(
        expect.objectContaining({ searchTerm: { name: "label", value: longEnglish } }),
        expect.any(AbortSignal),
        session.generation,
        undefined,
    );
    const englishQuery = search.mock.calls[1]?.[0];

    const englishChip = screen.getByText(`Label: ${longEnglish}`);
    expect(englishChip).toHaveClass("min-w-0", "wrap-anywhere");

    fireEvent.click(screen.getByRole("button", { name: "ไทย" }));

    const appliedFiltersTh = screen.getByLabelText("ตัวกรองที่ใช้");
    expect(appliedFiltersTh).toHaveClass("max-w-full", "min-w-0");
    expect(screen.getByText(`ชื่อกลุ่ม: ${longEnglish}`)).toHaveClass("min-w-0", "wrap-anywhere");
    expect(search).toHaveBeenCalledTimes(2);
    expect(search.mock.calls[1]?.[0]).toEqual(englishQuery);

    fireEvent.change(screen.getByLabelText("ค้นหาชื่อกลุ่ม"), { target: { value: longThai } });
    fireEvent.click(screen.getByRole("button", { name: "ค้นหา" }));

    await waitFor(() => expect(search).toHaveBeenCalledTimes(3));
    expect(search).toHaveBeenLastCalledWith(
        expect.objectContaining({ searchTerm: { name: "label", value: longThai } }),
        expect.any(AbortSignal),
        session.generation,
        undefined,
    );
    const thaiQuery = search.mock.calls[2]?.[0];

    const thaiChip = screen.getByText(`ชื่อกลุ่ม: ${longThai}`);
    expect(thaiChip).toHaveClass("min-w-0", "wrap-anywhere");

    fireEvent.click(screen.getByRole("button", { name: "English" }));

    expect(screen.getByLabelText("Applied filters")).toHaveClass("max-w-full", "min-w-0");
    expect(screen.getByText(`Label: ${longThai}`)).toHaveClass("min-w-0", "wrap-anywhere");
    expect(search).toHaveBeenCalledTimes(3);
    expect(search.mock.calls[2]?.[0]).toEqual(thaiQuery);
});

test("label sorting reloads the same page for the selected language and uses it for PDF", async () =>
{
    vi.stubEnv("VITE_API_BASE_URL", "http://localhost/api");
    const searches: { locale: string | null; query: unknown }[] = [];
    let exported: (typeof searches)[number] | undefined;
    server.use(
        mockHttp.post("http://localhost/api/v1/reports/requests/search", async ({ request }) =>
        {
            const locale = request.headers.get("accept-language");
            searches.push({ locale, query: await request.json() });
            const keys = locale === "th" ? ["REJECTED", "PENDING"] : ["PENDING", "REJECTED"];
            return HttpResponse.json(
                keys.map((key) => ({ dimension: "STATUS", key, label: key, count: 1 })),
                { headers: { "X-Pagination": JSON.stringify({ ...pagination, currentPage: 2, pageSize: 2, totalPages: 3, totalCount: 6, hasPrevious: true, hasNext: true }) } },
            );
        }),
        mockHttp.post("http://localhost/api/v1/reports/requests/pdf", async ({ request }) =>
        {
            exported = { locale: request.headers.get("accept-language"), query: await request.json() };
            return new HttpResponse(new TextEncoder().encode("%PDF-1.4"), { headers: { "Content-Type": "application/pdf" } });
        }),
    );
    vi.spyOn(URL, "createObjectURL").mockReturnValue("blob:http://localhost/thai-report");
    vi.spyOn(URL, "revokeObjectURL").mockImplementation(() => undefined);
    const download = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => undefined);

    render(<PreferencesProvider initialLanguage="en" detectClientLanguage={false}><MemoryRouter initialEntries={["/reports?sort=label+asc&page=2&pageSize=2"]}><LanguageControl /><ReportsPage /></MemoryRouter></PreferencesProvider>);
    await screen.findByText("Pending approval", { selector: "td" });
    expect(searches[0]?.locale).toBe("en");
    fireEvent.click(screen.getByRole("button", { name: "ไทย" }));

    await waitFor(() =>
    {
        const rows = within(screen.getByRole("table")).getAllByRole("row").slice(1);
        expect(rows[0]).toHaveTextContent("ไม่อนุมัติ");
        expect(rows[1]).toHaveTextContent("รออนุมัติ");
    });
    expect(searches).toHaveLength(2);
    expect(searches[1]).toEqual({ locale: "th", query: searches[0]?.query });
    expect(searches[1]?.query).toMatchObject({ pageNumber: 2, pageSize: 2, orderBy: "label asc" });

    fireEvent.click(screen.getByRole("button", { name: "ดาวน์โหลดหน้านี้เป็น PDF" }));
    await waitFor(() => expect(download).toHaveBeenCalledOnce());
    expect(exported).toEqual(searches[1]);
});
