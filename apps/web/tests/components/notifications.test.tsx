import { PreferencesProvider, usePreferences } from "../../app/modules/preferences/preferencesContext";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { createMemoryRouter, Link, MemoryRouter, Outlet, Route, RouterProvider, Routes, useLocation, useNavigate } from "react-router";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import type { z } from "zod";
import { paginationSchema, type AdminApprovalTaskSummary, type Notification, type UserSummary } from "@workflow/contracts";
import { ApiFailure } from "../../app/api/errors";
import { notificationsApi } from "../../app/api/notifications";
import * as configurationService from "../../app/services/configurationService";
import { reviewerManagementApi } from "../../app/api/reviewerManagement";
import EscalationsRoute from "../../app/routes/admin/escalations/index";
import { EscalationsPage } from "../../app/modules/admin/escalations/EscalationsPage";
import { NotificationBell } from "../../app/modules/notifications/NotificationBell";
import { NotificationProvider } from "../../app/modules/notifications/NotificationProvider";
import { NotificationsPage } from "../../app/modules/notifications/NotificationsPage";
import NotificationsRoute from "../../app/routes/notifications/index";

const sessionState = vi.hoisted(() => ({
    status: "authenticated" as const,
    generation: 1,
    user: {
        id: "10000000-0000-4000-8000-000000000001",
        displayName: "Admin Reviewer",
        email: "admin@example.test",
        roles: ["ADMINISTRATOR", "REVIEWER", "REQUESTER"],
        isActive: true,
        department: null,
    } as UserSummary,
}));

vi.mock("../../app/modules/auth/sessionContext", () => ({
    useSession: () => sessionState,
}));

type Pagination = z.infer<typeof paginationSchema>;

function makePagination(totalCount: number, pageNumber = 1, pageSize = 20): Pagination
{
    const totalPages = Math.max(0, Math.ceil(totalCount / pageSize));
    return {
        currentPage: pageNumber,
        pageSize,
        totalPages,
        totalCount,
        hasPrevious: pageNumber > 1,
        hasNext: pageNumber < totalPages,
    };
}

const taskAssignedNotification: Notification = {
    id: "20000000-0000-4000-8000-000000000001",
    kind: "TASK_ASSIGNED",
    title: "Review assigned",
    message: "REQ-2026-001 requires Stage 1 review.",
    requestId: "30000000-0000-4000-8000-000000000001",
    taskId: "40000000-0000-4000-8000-000000000001",
    createdAt: "2026-12-01T02:30:00.000Z",
    readAt: null,
};

const escalatedNotification: Notification = {
    id: "20000000-0000-4000-8000-000000000002",
    kind: "TASK_ESCALATED",
    title: "Overdue review escalated",
    message: "Stage 1 slot on REQ-2026-002 is overdue.",
    requestId: "30000000-0000-4000-8000-000000000002",
    taskId: "40000000-0000-4000-8000-000000000002",
    createdAt: "2026-12-01T03:00:00.000Z",
    readAt: null,
};

const approvedNotification: Notification = {
    id: "20000000-0000-4000-8000-000000000003",
    kind: "REQUEST_APPROVED",
    title: "Request approved",
    message: "REQ-2026-003 has been approved.",
    requestId: "30000000-0000-4000-8000-000000000003",
    createdAt: "2026-12-01T04:00:00.000Z",
    readAt: "2026-12-01T04:15:00.000Z",
};

const showDialog = Object.getOwnPropertyDescriptor(HTMLDialogElement.prototype, "showModal");
const closeDialog = Object.getOwnPropertyDescriptor(HTMLDialogElement.prototype, "close");
const originalVisibility = Object.getOwnPropertyDescriptor(document, "visibilityState");

function setVisibility(value: DocumentVisibilityState): void
{
    Object.defineProperty(document, "visibilityState", { configurable: true, value });
}

beforeEach(() =>
{
    Object.defineProperty(HTMLDialogElement.prototype, "showModal", { configurable: true, value: function (this: HTMLDialogElement)
    {
        this.setAttribute("open", "");
    } });
    Object.defineProperty(HTMLDialogElement.prototype, "close", { configurable: true, value: function (this: HTMLDialogElement)
    {
        this.removeAttribute("open");
    } });
    sessionState.generation = 1;
    sessionState.user = {
        id: "10000000-0000-4000-8000-000000000001",
        displayName: "Admin Reviewer",
        email: "admin@example.test",
        roles: ["ADMINISTRATOR", "REVIEWER", "REQUESTER"],
        isActive: true,
        department: null,
    };
    setVisibility("visible");
});

afterEach(() =>
{
    vi.useRealTimers();
    if (showDialog) Object.defineProperty(HTMLDialogElement.prototype, "showModal", showDialog);
    else Reflect.deleteProperty(HTMLDialogElement.prototype, "showModal");
    if (closeDialog) Object.defineProperty(HTMLDialogElement.prototype, "close", closeDialog);
    else Reflect.deleteProperty(HTMLDialogElement.prototype, "close");
    if (originalVisibility) Object.defineProperty(document, "visibilityState", originalVisibility);
    else Reflect.deleteProperty(document, "visibilityState");
    vi.restoreAllMocks();
});

test("UI-17 NotificationBell and NotificationsPage share state when marking single and all notifications read", async () =>
{
    let items: Notification[] = [taskAssignedNotification, escalatedNotification, approvedNotification];

    vi.spyOn(notificationsApi, "search").mockImplementation(async (query) =>
    {
        const unreadOnly = query.search.some((predicate) => predicate.name === "readAt" && predicate.condition === "ISNULL");
        const filtered = unreadOnly ? items.filter((item) => item.readAt === null) : items;
        return {
            items: filtered.slice(0, query.pageSize),
            pagination: makePagination(filtered.length, query.pageNumber, query.pageSize),
        };
    });

    vi.spyOn(notificationsApi, "markRead").mockImplementation(async (id) =>
    {
        const readAt = "2026-12-01T05:00:00.000Z";
        items = items.map((item) => (item.id === id ? { ...item, readAt } : item));
        return items.find((item) => item.id === id)!;
    });

    vi.spyOn(notificationsApi, "markAllRead").mockImplementation(async () =>
    {
        const readAt = "2026-12-01T05:05:00.000Z";
        const unreadCount = items.filter((item) => item.readAt === null).length;
        items = items.map((item) => (item.readAt === null ? { ...item, readAt } : item));
        return { updatedCount: unreadCount };
    });

    render(
        <MemoryRouter initialEntries={["/notifications"]}>
            <NotificationProvider>
                <NotificationBell />
                <NotificationsPage navigationPending={false} />
            </NotificationProvider>
        </MemoryRouter>,
    );

    expect(await screen.findByRole("button", { name: "Notifications, 2 unread" })).toBeInTheDocument();
    expect(await screen.findByText("Review assigned")).toBeVisible();
    expect(screen.getByText("Overdue review escalated")).toBeVisible();
    expect(screen.getByText("Request approved")).toBeVisible();

    // Mark single item read from inbox -> bell unread count immediately drops from 2 to 1
    const markReadButtons = screen.getAllByRole("button", { name: "Mark read" });
    expect(markReadButtons).toHaveLength(2);
    fireEvent.click(markReadButtons[0]!);

    await waitFor(() => expect(screen.getByRole("button", { name: "Notifications, 1 unread" })).toBeInTheDocument());
    expect(screen.getAllByRole("button", { name: "Mark read" })).toHaveLength(1);

    // Mark all read from inbox -> bell unread count becomes 0 and button disables
    fireEvent.click(screen.getByRole("button", { name: "Mark all as read" }));
    await waitFor(() => expect(screen.getByRole("button", { name: "Notifications" })).toBeInTheDocument());
    expect(screen.getByRole("button", { name: "Mark all as read" })).toBeDisabled();
});

test("filter tabs switch between All and Unread, format Bangkok times, and render safe destination links", async () =>
{
    const searchSpy = vi.spyOn(notificationsApi, "search").mockImplementation(async (query) =>
    {
        const unreadOnly = query.search.some((predicate) => predicate.name === "readAt" && predicate.condition === "ISNULL");
        if (unreadOnly)
        {
            return {
                items: [escalatedNotification],
                pagination: makePagination(1, query.pageNumber, query.pageSize),
            };
        }
        return {
            items: [taskAssignedNotification, escalatedNotification, approvedNotification],
            pagination: makePagination(3, query.pageNumber, query.pageSize),
        };
    });

    render(
        <MemoryRouter initialEntries={["/notifications"]}>
            <NotificationProvider>
                <NotificationsPage navigationPending={false} />
            </NotificationProvider>
        </MemoryRouter>,
    );

    expect(await screen.findByText("Review assigned")).toBeVisible();
    expect(screen.getByText(/1 Dec 2026.*09:30.*Bangkok/)).toBeVisible();

    const reviewLink = screen.getByRole("link", { name: "Open review task" });
    expect(reviewLink).toHaveAttribute("href", `/reviews/${taskAssignedNotification.taskId}`);

    const escalatedLink = screen.getByRole("link", { name: "Open escalations" });
    expect(escalatedLink).toHaveAttribute("href", `/admin/escalations?taskId=${escalatedNotification.taskId}`);
    expect(escalatedLink.getAttribute("href")).not.toContain("/requests/");

    const approvedLink = screen.getByRole("link", { name: "View request" });
    expect(approvedLink).toHaveAttribute("href", `/requests/${approvedNotification.requestId}`);

    fireEvent.click(screen.getByRole("tab", { name: /Unread/ }));
    await waitFor(() =>
    {
        expect(searchSpy).toHaveBeenLastCalledWith(
            expect.objectContaining({
                pageNumber: 1,
                pageSize: 20,
                search: [{ name: "readAt", condition: "ISNULL" }],
            }),
            expect.anything(),
        );
    });
    expect(screen.queryByText("Request approved")).not.toBeInTheDocument();
    expect(screen.getByText("Overdue review escalated")).toBeVisible();
});

test("withdrawal in the inbox remains readable and markable without a request link", async () =>
{
    const withdrawal: Notification = { ...taskAssignedNotification, kind: "REQUEST_WITHDRAWN", title: "Request withdrawn" };
    vi.spyOn(notificationsApi, "search").mockResolvedValue({ items: [withdrawal], pagination: makePagination(1) });
    const markRead = vi.spyOn(notificationsApi, "markRead").mockResolvedValue({ ...withdrawal, readAt: "2026-12-01T05:00:00.000Z" });
    render(<MemoryRouter><NotificationProvider><NotificationsPage navigationPending={false} /></NotificationProvider></MemoryRouter>);

    const entry = (await screen.findByText("Request withdrawn")).closest("article")!;
    expect(within(entry).queryByRole("link")).not.toBeInTheDocument();
    fireEvent.click(within(entry).getByRole("button", { name: "Mark read" }));
    await waitFor(() => expect(markRead).toHaveBeenCalledWith(withdrawal.id, expect.anything()));
});

function LanguageSwitch()
{
    const { language, setLanguage } = usePreferences();
    return <button type="button" onClick={() => setLanguage(language === "en" ? "th" : "en")}>Switch language</button>;
}

test("distinct empty and error retry states on NotificationsPage", async () =>
{
    let shouldFail = true;
    const search = vi.spyOn(notificationsApi, "search").mockImplementation(async () =>
    {
        if (shouldFail)
        {
            throw new ApiFailure({ kind: "http", status: 503, code: "SERVICE_UNAVAILABLE", message: "Temporary failure", requestId: "notifications-support" });
        }
        return {
            items: [],
            pagination: makePagination(0, 1, 20),
        };
    });

    render(
        <PreferencesProvider initialLanguage="en" detectClientLanguage={false}>
            <LanguageSwitch />
            <MemoryRouter initialEntries={["/notifications?filter=unread"]}>
                <NotificationProvider>
                    <NotificationsPage navigationPending={false} />
                </NotificationProvider>
            </MemoryRouter>
        </PreferencesProvider>,
    );

    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent("The service is temporarily unavailable. Try again. Request ID: notifications-support");
    const requests = search.mock.calls.length;
    fireEvent.click(screen.getByRole("button", { name: "Switch language" }));
    expect(alert).toHaveTextContent("บริการขัดข้องชั่วคราว");
    expect(alert).toHaveTextContent("รหัสอ้างอิง: notifications-support");
    expect(search).toHaveBeenCalledTimes(requests);

    shouldFail = false;
    fireEvent.click(within(alert).getByRole("button", { name: "ลองอีกครั้ง" }));
    expect(await screen.findByText("ไม่มีการแจ้งเตือนที่ยังไม่อ่าน")).toBeVisible();
});

test("UI-15 EscalationsPage supports TASK_ESCALATED destination, hides overdue on WAITING slots, and handles 409 stale conflict", async () =>
{
    const actionableTask: AdminApprovalTaskSummary = {
        id: "40000000-0000-4000-8000-000000000002",
        requestId: "30000000-0000-4000-8000-000000000002",
        requestNumber: "REQ-2026-002",
        stageNumber: 1,
        status: "ACTIONABLE",
        assignedReviewer: { id: "50000000-0000-4000-8000-000000000001", displayName: "Primary Reviewer" },
        dueAt: "2026-12-01T02:30:00.000Z",
        overdue: true,
        version: 3,
        createdAt: "2026-11-30T02:30:00.000Z",
        updatedAt: "2026-11-30T02:30:00.000Z",
    };

    const waitingTask: AdminApprovalTaskSummary = {
        id: "40000000-0000-4000-8000-000000000009",
        requestId: "30000000-0000-4000-8000-000000000009",
        requestNumber: "REQ-2026-009",
        stageNumber: 2,
        status: "WAITING",
        assignedReviewer: { id: "50000000-0000-4000-8000-000000000002", displayName: "Stage Two Reviewer" },
        dueAt: null,
        overdue: true,
        version: 1,
        createdAt: "2026-11-30T02:30:00.000Z",
        updatedAt: "2026-11-30T02:30:00.000Z",
    };

    const refreshedTask: AdminApprovalTaskSummary = {
        ...actionableTask,
        assignedReviewer: { id: "50000000-0000-4000-8000-000000000003", displayName: "Replacement Reviewer" },
        version: actionableTask.version + 1,
    };
    let reassigned = false;
    vi.spyOn(reviewerManagementApi, "adminSearch").mockImplementation(async () => ({
        items: [reassigned ? refreshedTask : actionableTask, waitingTask],
        pagination: makePagination(2, 1, 20),
    }));

    vi.spyOn(notificationsApi, "search").mockResolvedValue({
        items: [escalatedNotification],
        pagination: makePagination(1, 1, 5),
    });

    render(
        <PreferencesProvider initialLanguage="en" detectClientLanguage={false}>
            <LanguageSwitch />
            <MemoryRouter initialEntries={["/notifications"]}>
                <NotificationProvider>
                    <Routes>
                        <Route path="/notifications" element={<NotificationsPage navigationPending={false} />} />
                        <Route path="/admin/escalations" element={<EscalationsPage navigationPending={false} />} />
                    </Routes>
                </NotificationProvider>
            </MemoryRouter>
        </PreferencesProvider>,
    );

    const link = await screen.findByRole("link", { name: "Open escalations" });
    await act(async () =>
    {
        fireEvent.click(link);
    });

    expect(await screen.findByRole("heading", { name: "Escalations and reviewer routing" })).toBeVisible();
    expect(await screen.findAllByText("REQ-2026-002")).not.toHaveLength(0);
    expect(screen.getAllByText("Escalated task").length).toBeGreaterThan(0);

    // WAITING task renders "—" and never shows Overdue
    const desktopRows = screen.getAllByRole("row");
    const waitingRow = desktopRows.find((row) => within(row).queryByText("REQ-2026-009"));
    expect(waitingRow).toBeDefined();
    expect(within(waitingRow!).getByText(/Waiting/)).toBeVisible();
    expect(within(waitingRow!).getByText("—")).toBeVisible();
    expect(within(waitingRow!).queryByText("Overdue")).not.toBeInTheDocument();

    const adminSearch = vi.mocked(reviewerManagementApi.adminSearch);
    vi.spyOn(configurationService, "lookupConfiguration").mockResolvedValue({
        items: [{ id: "50000000-0000-4000-8000-000000000003", label: "Replacement Reviewer" }],
        pagination: makePagination(1, 1, 10),
    });
    const reassign = vi.spyOn(reviewerManagementApi, "reassign").mockRejectedValueOnce({ status: 409 }).mockImplementation(async () =>
    {
        reassigned = true;
        return {} as Awaited<ReturnType<typeof reviewerManagementApi.reassign>>;
    });

    // ACTIONABLE overdue task renders Bangkok time + Overdue indicator
    const actionableRow = desktopRows.find((row) => within(row).queryByText("REQ-2026-002"));
    expect(actionableRow).toBeDefined();
    expect(within(actionableRow!).getByText(/1 Dec 2026.*09:30.*Bangkok/)).toBeVisible();
    expect(within(actionableRow!).getByText(/Actionable/)).toBeVisible();
    expect(within(actionableRow!).getByText("Overdue")).toBeVisible();
    fireEvent.click(within(actionableRow!).getByRole("button", { name: "Reassign reviewer" }));
    let dialog = screen.getByRole("dialog", { name: "Reassign reviewer" });
    expect(within(dialog).getByText(/1 Dec 2026.*09:30.*\(Bangkok\)/)).toBeVisible();
    fireEvent.click(within(dialog).getByRole("button", { name: "Choose reviewer" }));
    fireEvent.click((await screen.findAllByRole("button", { name: "Select Replacement Reviewer" }))[0]!);
    expect(within(dialog).getByRole("button", { name: "Confirm reassignment" })).toBeDisabled();
    fireEvent.change(within(dialog).getByLabelText("Reason (required)"), { target: { value: "Workload" } });
    const requestsBeforeSwitch = adminSearch.mock.calls.length;
    fireEvent.click(screen.getByRole("button", { name: "Switch language" }));
    expect(screen.getByLabelText("เรียงลำดับ")).toHaveValue("dueAt asc");
    expect(screen.getByRole("option", { name: "อัปเดตล่าสุดก่อน" })).toHaveValue("updatedAt desc");
    expect(within(dialog).getByLabelText("เหตุผล (จำเป็น)")).toHaveValue("Workload");
    expect(within(dialog).getByText(/09:30.*\(กรุงเทพฯ\)/)).toBeVisible();
    expect(dialog).toHaveTextContent("Replacement Reviewer");
    expect(adminSearch).toHaveBeenCalledTimes(requestsBeforeSwitch);
    fireEvent.click(screen.getByRole("button", { name: "Switch language" }));
    fireEvent.click(within(dialog).getByRole("button", { name: "Confirm reassignment" }));
    expect(await within(dialog).findByRole("alert")).toBeVisible();
    expect(within(dialog).getByRole("button", { name: "Confirm reassignment" })).toBeDisabled();
    fireEvent.click(within(dialog).getByRole("button", { name: "Close and refresh" }));
    await waitFor(() => expect(adminSearch.mock.calls.length).toBeGreaterThan(1));
    fireEvent.click((await screen.findAllByRole("button", { name: "Reassign reviewer" }))[0]!);
    dialog = screen.getByRole("dialog", { name: "Reassign reviewer" });
    fireEvent.click(within(dialog).getByRole("button", { name: "Choose reviewer" }));
    fireEvent.click((await screen.findAllByRole("button", { name: "Select Replacement Reviewer" }))[0]!);
    fireEvent.change(within(dialog).getByLabelText("Reason (required)"), { target: { value: "Workload" } });
    fireEvent.click(within(dialog).getByRole("button", { name: "Confirm reassignment" }));
    await waitFor(() => expect(reassign).toHaveBeenCalledTimes(2));
    const refreshedRow = await findHighlightedRow(actionableTask.requestNumber);
    expect(within(refreshedRow).getByText("Replacement Reviewer")).toBeVisible();
    expect(within(refreshedRow).getByText(new RegExp(`Task version ${refreshedTask.version}$`))).toBeVisible();
    expect(within(refreshedRow).getByText(/1 Dec 2026.*09:30.*Bangkok/)).toBeVisible();
    expect(reassign.mock.calls[1]?.slice(0, 2)).toEqual([actionableTask.id, {
        reviewerId: refreshedTask.assignedReviewer.id,
        expectedVersion: actionableTask.version,
        reason: "Workload",
    }]);
    expect(adminSearch.mock.calls.length).toBeGreaterThan(2);
});

test.each(["single", "all"])("unread page returns to page one after %s read mutation", async (kind) =>
{
    let read = false;
    vi.spyOn(notificationsApi, "search").mockImplementation(async (query) => ({
        items: query.pageSize === 5 ? (read ? [] : [taskAssignedNotification]) : query.pageNumber === 2 && !read ? [taskAssignedNotification] : [],
        pagination: makePagination(read ? 0 : 21, query.pageNumber, query.pageSize),
    }));
    vi.spyOn(notificationsApi, "markRead").mockImplementation(async () =>
    {
        read = true;
        return { ...taskAssignedNotification, readAt: "2026-12-01T05:00:00.000Z" };
    });
    vi.spyOn(notificationsApi, "markAllRead").mockImplementation(async () =>
    {
        read = true;
        return { updatedCount: 21 };
    });
    render(<MemoryRouter initialEntries={["/notifications?filter=unread&page=2"]}><NotificationProvider><NotificationsPage navigationPending={false} /></NotificationProvider></MemoryRouter>);
    await screen.findByRole("button", { name: "Mark read" });
    fireEvent.click(screen.getByRole("button", { name: kind === "all" ? "Mark all as read" : "Mark read" }));
    expect(await screen.findByText("You have no unread notifications.")).toBeVisible();
    await waitFor(() => expect(screen.getByRole("button", { name: "Previous" })).toBeDisabled());
});

test.each([["en", "Notifications", "You have no notifications yet."], ["th", "การแจ้งเตือน", "ยังไม่มีการแจ้งเตือน"]])(
    "renders %s notification copy in both themes", async (language, title, empty) =>
    {
        const descriptor = Object.getOwnPropertyDescriptor(navigator, "languages");
        Object.defineProperty(navigator, "languages", { configurable: true, value: [language] });
        try
        {
            vi.spyOn(notificationsApi, "search").mockResolvedValue({ items: [], pagination: makePagination(0) });
            const view = render(<PreferencesProvider initialLanguage={language as "en" | "th"} detectClientLanguage={false}><MemoryRouter><div className="dark"><NotificationProvider><NotificationsPage navigationPending={false} /></NotificationProvider></div></MemoryRouter></PreferencesProvider>);
            expect(await screen.findByRole("heading", { name: title })).toBeVisible();
            expect(await screen.findByText(empty)).toBeVisible();
            view.rerender(<PreferencesProvider initialLanguage={language as "en" | "th"} detectClientLanguage={false}><MemoryRouter><div className="light"><NotificationProvider><NotificationsPage navigationPending={false} /></NotificationProvider></div></MemoryRouter></PreferencesProvider>);
            expect(screen.getByRole("heading", { name: title })).toBeVisible();
        }
        finally
        {
            if (descriptor) Object.defineProperty(navigator, "languages", descriptor);
            else Reflect.deleteProperty(navigator, "languages");
        }
    },
);

test("new unread notification survives mark-all and late pre-mutation searches", async () =>
{
    const newer = { ...escalatedNotification, title: "New after mark all", createdAt: "2026-12-01T06:00:00.000Z" };
    let stale = false;
    let finished = false;
    const late: ((value: { items: Notification[]; pagination: Pagination }) => void)[] = [];
    let finish!: () => void;
    const pending = new Promise<void>((resolve) =>
    {
        finish = resolve;
    });
    const search = vi.spyOn(notificationsApi, "search").mockImplementation((query) =>
    {
        if (stale && !finished)
        {
            return new Promise((resolve) =>
            {
                late.push(resolve);
            });
        }
        const items = finished ? [newer] : [taskAssignedNotification];
        return Promise.resolve({ items, pagination: makePagination(items.length, query.pageNumber, query.pageSize) });
    });
    vi.spyOn(notificationsApi, "markAllRead").mockImplementation(async () =>
    {
        await pending;
        finished = true;
        return { updatedCount: 1 };
    });
    render(<MemoryRouter initialEntries={["/notifications?filter=unread"]}><NotificationProvider><NotificationBell /><NotificationsPage navigationPending={false} /></NotificationProvider></MemoryRouter>);
    await screen.findByText("Review assigned");
    await screen.findByRole("button", { name: "Notifications, 1 unread" });
    stale = true;
    fireEvent.click(screen.getByRole("button", { name: "Refresh" }));
    await waitFor(() => expect(late).toHaveLength(2));
    fireEvent.click(screen.getByRole("button", { name: "Mark all as read" }));
    const calls = search.mock.calls.length;
    act(() => document.dispatchEvent(new Event("visibilitychange")));
    expect(search).toHaveBeenCalledTimes(calls);
    await act(async () => finish());
    expect(await screen.findByText("New after mark all")).toBeVisible();
    expect(screen.getByRole("button", { name: "Notifications, 1 unread" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Mark read" })).toBeEnabled();
    expect(screen.getByText("1 results")).toBeVisible();
    expect(screen.getByText("Page 1 of 1")).toBeVisible();
    await act(async () =>
    {
        late.forEach((resolve) => resolve({ items: [taskAssignedNotification], pagination: makePagination(21) }));
    });
    expect(screen.getByText("New after mark all")).toBeVisible();
    expect(screen.queryByText("Review assigned")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Notifications, 1 unread" })).toBeInTheDocument();
    expect(screen.getByText("1 results")).toBeVisible();
    expect(screen.getByText("Page 1 of 1")).toBeVisible();
    expect(screen.getByRole("button", { name: "Next" })).toBeDisabled();
});

test("failed mark-all keeps authoritative unread state and error until recovery", async () =>
{
    let read = false;
    vi.spyOn(notificationsApi, "search").mockImplementation(async (query) => ({
        items: read ? [] : [taskAssignedNotification], pagination: makePagination(read ? 0 : 1, query.pageNumber, query.pageSize),
    }));
    vi.spyOn(notificationsApi, "markAllRead").mockRejectedValueOnce(new Error("offline")).mockImplementation(async () =>
    {
        read = true;
        return { updatedCount: 1 };
    });
    render(<MemoryRouter initialEntries={["/notifications?filter=unread"]}><NotificationProvider><NotificationBell /><NotificationsPage navigationPending={false} /></NotificationProvider></MemoryRouter>);
    await screen.findByText("Review assigned");
    await screen.findByRole("button", { name: "Notifications, 1 unread" });
    fireEvent.click(screen.getByRole("button", { name: "Mark all as read" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Could not mark notifications as read.");
    expect(screen.getByText("Review assigned")).toBeVisible();
    expect(screen.getByRole("button", { name: "Notifications, 1 unread" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Mark all as read" }));
    expect(await screen.findByText("You have no unread notifications.")).toBeVisible();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Notifications" })).toBeInTheDocument();
});

test("UI-17 periodic 45s poll and visibility return synchronize both bell and open inbox, and unmount stops inbox polling", async () =>
{
    vi.useFakeTimers();
    let items: Notification[] = [];

    const searchSpy = vi.spyOn(notificationsApi, "search").mockImplementation(async (query) =>
    {
        const unreadOnly = query.search.some((predicate) => predicate.name === "readAt" && predicate.condition === "ISNULL");
        const filtered = unreadOnly ? items.filter((item) => item.readAt === null) : items;
        const start = (query.pageNumber - 1) * query.pageSize;
        return {
            items: filtered.slice(start, start + query.pageSize),
            pagination: makePagination(filtered.length, query.pageNumber, query.pageSize),
        };
    });

    render(
        <MemoryRouter initialEntries={["/notifications?filter=unread"]}>
            <NotificationProvider>
                <NotificationBell />
                <Link to="/dashboard">Leave inbox</Link>
                <Routes>
                    <Route path="/notifications" element={<NotificationsPage navigationPending={false} />} />
                    <Route path="/dashboard" element={<div>Dashboard view</div>} />
                </Routes>
            </NotificationProvider>
        </MemoryRouter>,
    );

    await act(async () =>
    {
        await Promise.resolve();
    });
    expect(screen.getByRole("button", { name: "Notifications" })).toBeInTheDocument();
    expect(screen.getByText("You have no unread notifications.")).toBeVisible();

    // 1. New notification arrives while inbox is open -> 45s poll updates both bell and inbox
    items = [taskAssignedNotification];
    await act(async () =>
    {
        await vi.advanceTimersByTimeAsync(45_000);
    });
    expect(screen.getByRole("button", { name: "Notifications, 1 unread" })).toBeInTheDocument();
    expect(screen.getByText("Review assigned")).toBeVisible();

    // 2. Notification marked read in another session -> 45s poll updates both unread inbox and bell
    items = [{ ...taskAssignedNotification, readAt: "2026-12-01T05:00:00.000Z" }];
    await act(async () =>
    {
        await vi.advanceTimersByTimeAsync(45_000);
    });
    expect(screen.getByRole("button", { name: "Notifications" })).toBeInTheDocument();
    expect(screen.queryByText("Review assigned")).not.toBeInTheDocument();
    expect(screen.getByText("You have no unread notifications.")).toBeVisible();

    // 3. Hidden tab pauses periodic polling; returning to visible revalidates both bell and inbox immediately
    setVisibility("hidden");
    act(() =>
    {
        document.dispatchEvent(new Event("visibilitychange"));
    });
    items = [escalatedNotification];
    const callsWhileHidden = searchSpy.mock.calls.length;
    await act(async () =>
    {
        await vi.advanceTimersByTimeAsync(90_000);
    });
    expect(searchSpy).toHaveBeenCalledTimes(callsWhileHidden);

    setVisibility("visible");
    await act(async () =>
    {
        document.dispatchEvent(new Event("visibilitychange"));
        await Promise.resolve();
    });
    expect(screen.getByRole("button", { name: "Notifications, 1 unread" })).toBeInTheDocument();
    expect(screen.getByText("Overdue review escalated")).toBeVisible();

    // 4. Leaving /notifications deactivates inbox query while header bell polling continues
    await act(async () =>
    {
        fireEvent.click(screen.getByRole("link", { name: "Leave inbox" }));
    });
    expect(screen.getByText("Dashboard view")).toBeVisible();

    searchSpy.mockClear();
    items = [taskAssignedNotification, escalatedNotification];
    await act(async () =>
    {
        await vi.advanceTimersByTimeAsync(45_000);
    });
    expect(searchSpy).toHaveBeenCalledTimes(1);
    expect(searchSpy).toHaveBeenCalledWith(
        expect.objectContaining({ pageSize: 5 }),
        expect.anything(),
    );
    expect(screen.getByRole("button", { name: "Notifications, 2 unread" })).toBeInTheDocument();
});

test("UI-17 polling defers during pending single markRead and recovers out-of-range unread page when emptied remotely", async () =>
{
    vi.useFakeTimers();
    const bulkUnread: Notification[] = Array.from({ length: 21 }, (_, index) => ({
        ...taskAssignedNotification,
        id: `20000000-0000-4000-8000-${String(index + 1).padStart(12, "0")}`,
        title: `Unread item #${index + 1}`,
    }));
    let items: Notification[] = [...bulkUnread];

    const searchSpy = vi.spyOn(notificationsApi, "search").mockImplementation(async (query) =>
    {
        const unreadOnly = query.search.some((predicate) => predicate.name === "readAt" && predicate.condition === "ISNULL");
        const filtered = unreadOnly ? items.filter((item) => item.readAt === null) : items;
        const start = (query.pageNumber - 1) * query.pageSize;
        return {
            items: filtered.slice(start, start + query.pageSize),
            pagination: makePagination(filtered.length, query.pageNumber, query.pageSize),
        };
    });

    let finishMarkRead!: () => void;
    const pendingMarkRead = new Promise<void>((resolve) =>
    {
        finishMarkRead = resolve;
    });

    vi.spyOn(notificationsApi, "markRead").mockImplementation(async (id) =>
    {
        await pendingMarkRead;
        const readAt = "2026-12-01T05:10:00.000Z";
        items = items.map((item) => (item.id === id ? { ...item, readAt } : item));
        return items.find((item) => item.id === id)!;
    });

    render(
        <MemoryRouter initialEntries={["/notifications?filter=unread&page=2"]}>
            <NotificationProvider>
                <NotificationBell />
                <NotificationsPage navigationPending={false} />
            </NotificationProvider>
        </MemoryRouter>,
    );

    await act(async () =>
    {
        await Promise.resolve();
    });
    expect(screen.getByText("Unread item #21")).toBeVisible();
    expect(screen.getByRole("button", { name: "Notifications, 21 unread" })).toBeInTheDocument();

    // Pending single mark-read defers periodic 45s poll so stale server state cannot overwrite pending state
    fireEvent.click(screen.getByRole("button", { name: "Mark read" }));
    const callsDuringMutation = searchSpy.mock.calls.length;
    await act(async () =>
    {
        await vi.advanceTimersByTimeAsync(45_000);
    });
    expect(searchSpy).toHaveBeenCalledTimes(callsDuringMutation);

    await act(async () =>
    {
        finishMarkRead();
        await Promise.resolve();
    });
    await act(async () =>
    {
        await Promise.resolve();
    });
    expect(screen.getByRole("button", { name: "Notifications, 20 unread" })).toBeInTheDocument();
    expect(screen.getByText("Unread item #1")).toBeVisible();
    expect(screen.getByText(/Page 1 of 1/)).toBeVisible();

    // Navigate to page 2 after 21st item arrives again, then empty page 2 remotely in another session -> poll recovers to page 1
    items = [...bulkUnread];
    await act(async () =>
    {
        await vi.advanceTimersByTimeAsync(45_000);
    });
    expect(screen.getByRole("button", { name: "Next" })).toBeEnabled();
    await act(async () =>
    {
        fireEvent.click(screen.getByRole("button", { name: "Next" }));
        await Promise.resolve();
    });
    expect(screen.getByText("Unread item #21")).toBeVisible();
    expect(screen.getByText(/Page 2 of 2/)).toBeVisible();

    items = bulkUnread.slice(0, 5);
    await act(async () =>
    {
        await vi.advanceTimersByTimeAsync(45_000);
    });
    await act(async () =>
    {
        await Promise.resolve();
    });
    expect(screen.getByRole("button", { name: "Notifications, 5 unread" })).toBeInTheDocument();
    expect(screen.getByText("Unread item #1")).toBeVisible();
    expect(screen.getByText(/Page 1 of 1/)).toBeVisible();
    expect(screen.getByRole("button", { name: "Previous" })).toBeDisabled();
});

const locatorTask: AdminApprovalTaskSummary = {
    id: "40000000-0000-4000-8000-0000000000ab", requestId: "30000000-0000-4000-8000-000000000002",
    requestNumber: "REQ-LOCATOR", stageNumber: 1, status: "ACTIONABLE",
    assignedReviewer: { id: "50000000-0000-4000-8000-000000000001", displayName: "Reviewer" },
    dueAt: "2026-12-01T02:30:00.000Z", overdue: true, version: 1,
    createdAt: "2026-11-30T02:30:00.000Z", updatedAt: "2026-11-30T02:30:00.000Z",
};

const unrelatedTask: AdminApprovalTaskSummary = {
    ...locatorTask, id: "40000000-0000-4000-8000-0000000000cd", requestNumber: "REQ-UNRELATED",
};

const focusedUrl = `/admin/escalations?taskId=${locatorTask.id}`;

function locatorPage(page: number, matching: boolean)
{
    return { items: [matching ? locatorTask : unrelatedTask], pagination: makePagination(21, page) };
}

async function findHighlightedRow(requestNumber = locatorTask.requestNumber)
{
    const cell = await screen.findByText(requestNumber, { selector: "td" });
    expect(within(cell).getByText("Escalated task")).toBeVisible();
    return cell.closest("tr")!;
}

function LocatorNavigation()
{
    const navigate = useNavigate();
    const location = useLocation();
    return <>
        <output aria-label="Current query">{location.search}</output>
        <button type="button" onClick={() => void navigate(-1)}>Browser Back</button>
        <button type="button" onClick={() => void navigate(1)}>Browser Forward</button>
        <EscalationsPage navigationPending={false} />
    </>;
}

test("escalation locator scans later pages and preserves filters", async () =>
{
    let finishReload!: (result: Awaited<ReturnType<typeof reviewerManagementApi.adminSearch>>) => void;
    const reload = new Promise<Awaited<ReturnType<typeof reviewerManagementApi.adminSearch>>>((resolve) =>
    {
        finishReload = resolve;
    });
    const search = vi.spyOn(reviewerManagementApi, "adminSearch").mockImplementation(async (query) =>
    {
        if (search.mock.calls.length === 3) return reload;
        return { items: query.pageNumber === 2 ? [locatorTask] : [], pagination: makePagination(21, query.pageNumber, 20) };
    });
    render(<MemoryRouter initialEntries={[`/admin/escalations?taskId=${locatorTask.id}&status=ACTIONABLE`]}><EscalationsPage navigationPending={false} /></MemoryRouter>);
    await waitFor(() => expect(search).toHaveBeenCalledTimes(3));
    expect(search.mock.calls[2]![0].pageNumber).toBe(2);
    expect(search.mock.calls[2]![0].search).toContainEqual({ name: "status", condition: "EQUAL", value: "ACTIONABLE" });
    await act(async () =>
    {
        finishReload({ items: [locatorTask], pagination: makePagination(21, 2, 20) });
    });
    expect(await screen.findByText(/Page 2 of 2/)).toBeVisible();
    await findHighlightedRow();
    expect(search.mock.calls.slice(0, 2).map(([query]) => query.pageNumber)).toEqual([1, 2]);
    expect(search.mock.calls[1]![0].search).toContainEqual({ name: "status", condition: "EQUAL", value: "ACTIONABLE" });
});

test("escalation locator reports exhausted targets and recovers malformed links", async () =>
{
    const search = vi.spyOn(reviewerManagementApi, "adminSearch").mockImplementation(async (query) => locatorPage(query.pageNumber, false));
    const view = render(<MemoryRouter initialEntries={[`/admin/escalations?taskId=${locatorTask.id}`]}><EscalationsPage navigationPending={false} /></MemoryRouter>);
    expect(await screen.findByText(/unavailable or has been resolved/)).toBeVisible();
    expect(search.mock.calls.map(([query]) => query.pageNumber)).toEqual([1, 2]);
    expect(screen.queryByText(unrelatedTask.requestNumber)).not.toBeInTheDocument();
    view.unmount();
    search.mockClear();
    render(<MemoryRouter initialEntries={["/admin/escalations?taskId=invalid&status=WAITING"]}><EscalationsPage navigationPending={false} /></MemoryRouter>);
    expect(await screen.findByText("Invalid URL parameters. Valid settings were restored.")).toBeVisible();
    expect(search.mock.calls.map(([query]) => query.search)).toEqual([[{ name: "status", condition: "EQUAL", value: "WAITING" }]]);
});

test("escalation search respects access, cancellation and normal pagination", async () =>
{
    const search = vi.spyOn(reviewerManagementApi, "adminSearch").mockImplementation(async (query) => ({ items: [], pagination: makePagination(21, query.pageNumber) }));
    sessionState.user.roles = ["REVIEWER"];
    const denied = render(<MemoryRouter initialEntries={[`/admin/escalations?taskId=${locatorTask.id}`]}><EscalationsPage navigationPending={false} /></MemoryRouter>);
    expect(screen.getByText("Administrator access required.")).toBeVisible();
    expect(search).not.toHaveBeenCalled();
    denied.unmount();
    sessionState.user.roles = ["ADMINISTRATOR"];
    const normal = render(<MemoryRouter initialEntries={["/admin/escalations"]}><EscalationsPage navigationPending={false} /></MemoryRouter>);
    fireEvent.click(await screen.findByRole("button", { name: "Next" }));
    await waitFor(() => expect(search.mock.calls.map(([query]) => query.pageNumber)).toEqual([1, 2]));
    normal.unmount();
    search.mockReset();
    let resolve!: (result: Awaited<ReturnType<typeof reviewerManagementApi.adminSearch>>) => void;
    search.mockImplementation(() => new Promise((done) =>
    {
        resolve = done;
    }));
    const pending = render(<MemoryRouter initialEntries={[`/admin/escalations?taskId=${locatorTask.id}`]}><EscalationsPage navigationPending={false} /></MemoryRouter>);
    await waitFor(() => expect(search).toHaveBeenCalledTimes(1));
    const signal = search.mock.calls[0]![1]!;
    pending.unmount();
    expect(signal.aborted).toBe(true);
    await act(async () => resolve({ items: [], pagination: makePagination(21) }));
    expect(search).toHaveBeenCalledTimes(1);
});

test("escalation locator ignores a previous session response", async () =>
{
    let resolve!: (result: Awaited<ReturnType<typeof reviewerManagementApi.adminSearch>>) => void;
    const search = vi.spyOn(reviewerManagementApi, "adminSearch")
        .mockImplementationOnce(() => new Promise((done) =>
    {
        resolve = done;
    }))
        .mockResolvedValue({ items: [], pagination: makePagination(0) });
    const page = <MemoryRouter initialEntries={[`/admin/escalations?taskId=${locatorTask.id}`]}><EscalationsPage navigationPending={false} /></MemoryRouter>;
    const view = render(page);
    await waitFor(() => expect(search).toHaveBeenCalledTimes(1));
    const signal = search.mock.calls[0]![1]!;
    sessionState.generation++;
    view.rerender(<MemoryRouter initialEntries={[`/admin/escalations?taskId=${locatorTask.id}`]}><EscalationsPage navigationPending={false} /></MemoryRouter>);
    await waitFor(() => expect(search).toHaveBeenCalledTimes(2));
    expect(signal.aborted).toBe(true);
    await act(async () => resolve({ items: [locatorTask], pagination: makePagination(21) }));
    expect(screen.queryByText("REQ-LOCATOR")).not.toBeInTheDocument();
    expect(search).toHaveBeenCalledTimes(2);
});

function inboxNavigationSetup()
{
    let count = 21;
    const items = Array.from({ length: 21 }, (_, index) => ({
        ...taskAssignedNotification,
        id: `20000000-0000-4000-8000-${String(index + 1).padStart(12, "0")}`,
        title: `Navigation item ${index + 1}`,
    }));
    const destination = deferred<null>();
    const action = deferred<null>();
    const mutation = deferred<void>();
    const search = vi.spyOn(notificationsApi, "search").mockImplementation(async (query) => ({
        items: items.slice((query.pageNumber - 1) * query.pageSize, Math.min(count, query.pageNumber * query.pageSize)),
        pagination: makePagination(count, query.pageNumber, query.pageSize),
    }));
    const markRead = vi.spyOn(notificationsApi, "markRead").mockImplementation(async (id) =>
    {
        await mutation.promise;
        count = 20;
        return { ...items.find((item) => item.id === id)!, readAt: "2026-12-01T05:00:00.000Z" };
    });
    const router = createMemoryRouter([{
        element: <NotificationProvider><Outlet /></NotificationProvider>,
        children: [
            { path: "/notifications", element: <NotificationsRoute /> },
            { path: "/reviews/:id", loader: () => destination.promise, element: <p>Review destination</p> },
            { path: "/other", loader: () => destination.promise, action: () => action.promise, element: <p>Other destination</p> },
            { path: "/signed-out", element: <p>Signed out</p> },
        ],
    }], { initialEntries: ["/notifications?filter=unread&page=2"] });
    const view = render(<RouterProvider router={router} />);
    return { router, view, destination, action, mutation, markRead, search, invalidate: () =>
    {
        count = 20;
    } };
}

async function refreshInvalidPage()
{
    fireEvent.click(screen.getByRole("button", { name: "Refresh" }));
    await waitFor(() => expect(screen.getByText("You have no unread notifications.")).toBeVisible());
}

test("INBOX-NAV-01 unread link remains pending through mark-read reconciliation", async () =>
{
    const setup = inboxNavigationSetup();
    fireEvent.click(await screen.findByRole("link", { name: "Open review task" }));
    expect(setup.router.state.navigation.state).toBe("loading");
    expect(setup.router.state.navigation.location?.pathname).toBe(`/reviews/${taskAssignedNotification.taskId}`);
    expect(setup.markRead).toHaveBeenCalledWith("20000000-0000-4000-8000-000000000021", expect.anything());
    await act(async () => setup.mutation.resolve());
    await waitFor(() => expect(setup.search.mock.calls.filter(([q]) => q.pageSize === 20).length).toBeGreaterThan(1));
    await waitFor(() => expect(screen.getByText("You have no unread notifications.")).toBeVisible());
    expect(setup.router.state.navigation.location?.pathname).toBe(`/reviews/${taskAssignedNotification.taskId}`);
    await act(async () => setup.destination.resolve(null));
    await waitFor(() => expect(setup.router.state.location.pathname).toBe(`/reviews/${taskAssignedNotification.taskId}`));
});

test("INBOX-NAV-02 unrelated loading navigation survives refresh", async () =>
{
    const setup = inboxNavigationSetup();
    await screen.findByText("Navigation item 21");
    act(() =>
    {
        void setup.router.navigate("/other");
    });
    expect(setup.router.state.navigation.state).toBe("loading");
    setup.invalidate();
    await refreshInvalidPage();
    expect(setup.router.state.navigation.location?.pathname).toBe("/other");
    expect(setup.router.state.location.search).toBe("?filter=unread&page=2");
    await act(async () => setup.destination.resolve(null));
    await waitFor(() => expect(setup.router.state.location.pathname).toBe("/other"));
});

test("INBOX-NAV-03 submitting action survives refresh", async () =>
{
    const setup = inboxNavigationSetup();
    await screen.findByText("Navigation item 21");
    act(() =>
    {
        void setup.router.navigate("/other", { formMethod: "post", formData: new FormData() });
    });
    expect(setup.router.state.navigation.state).toBe("submitting");
    setup.invalidate();
    await refreshInvalidPage();
    expect(setup.router.state.navigation.state).toBe("submitting");
    expect(setup.router.state.navigation.location?.pathname).toBe("/other");
    await act(async () =>
    {
        setup.action.resolve(null); setup.destination.resolve(null);
    });
    await waitFor(() => expect(setup.router.state.location.pathname).toBe("/other"));
});

test("INBOX-NAV-04 cancellation returns idle and corrects invalid page preserving filter", async () =>
{
    const setup = inboxNavigationSetup();
    await screen.findByText("Navigation item 21");
    act(() =>
    {
        void setup.router.navigate("/other");
    });
    setup.invalidate();
    await refreshInvalidPage();
    const states: string[] = [];
    const unsubscribe = setup.router.subscribe((state) => states.push(state.navigation.state));
    await act(async () =>
    {
        await setup.router.navigate("/notifications?filter=unread&page=2");
    });
    await waitFor(() => expect(setup.router.state.location.search).toBe("?filter=unread"));
    unsubscribe();
    expect(states).toContain("idle");
    expect(await screen.findByText("Navigation item 1")).toBeVisible();
    expect(screen.getByRole("tab", { name: /Unread/ })).toHaveAttribute("aria-selected", "true");
});

test("INBOX-NAV-05 stale inbox response cannot restore URL after departure and session change", async () =>
{
    const setup = inboxNavigationSetup();
    await screen.findByText("Navigation item 21");
    const stale = deferred<Awaited<ReturnType<typeof notificationsApi.search>>>();
    setup.search.mockImplementation((query) => query.pageSize === 20 ? stale.promise : Promise.resolve({ items: [], pagination: makePagination(0) }));
    fireEvent.click(screen.getByRole("button", { name: "Refresh" }));
    await act(async () =>
    {
        await setup.router.navigate("/signed-out");
    });
    sessionState.generation++;
    setup.view.rerender(<RouterProvider router={setup.router} />);
    await act(async () => stale.resolve({ items: [], pagination: makePagination(20, 2) }));
    expect(setup.router.state.location.pathname).toBe("/signed-out");
    expect(screen.getByText("Signed out")).toBeVisible();
});

test.each([
    { entry: 1, target: 1, requests: [1] },
    { entry: 2, target: 2, requests: [2] },
    { entry: 2, target: 1, requests: [2, 1, 1] },
])("escalation cold navigation validates page $entry and highlights the exact task on page $target", async ({ entry, target, requests }) =>
{
    const search = vi.spyOn(reviewerManagementApi, "adminSearch").mockImplementation(async (query) =>
        locatorPage(query.pageNumber, query.pageNumber === target));
    const route = `/admin/escalations?taskId=${locatorTask.id.toUpperCase()}&page=${entry}`;
    render(<MemoryRouter initialEntries={[route]}><EscalationsPage navigationPending={false} /></MemoryRouter>);
    await findHighlightedRow();
    expect(screen.getByText(new RegExp(`Page ${target} of 2`))).toBeVisible();
    expect(search.mock.calls.map(([query]) => query.pageNumber)).toEqual(requests);
});

test("manual pagination clears task focus and browser Back restores and revalidates it", async () =>
{
    let targetPage = 2;
    const search = vi.spyOn(reviewerManagementApi, "adminSearch").mockImplementation(async (query) =>
        locatorPage(query.pageNumber, query.pageNumber === targetPage));
    render(<MemoryRouter initialEntries={["/admin/escalations", focusedUrl]}><LocatorNavigation /></MemoryRouter>);

    await findHighlightedRow();
    expect(screen.getByLabelText("Current query")).toHaveTextContent(`taskId=${locatorTask.id}&page=2`);
    fireEvent.click(screen.getByRole("button", { name: "Previous" }));
    expect(await screen.findByRole("row", { name: new RegExp(`^${unrelatedTask.requestNumber}`) })).toBeVisible();
    expect(screen.getByLabelText("Current query")).toHaveTextContent(/^\?page=1$/);

    targetPage = 1;
    search.mockClear();
    fireEvent.click(screen.getByRole("button", { name: "Browser Back" }));
    await findHighlightedRow();
    expect(screen.getByLabelText("Current query")).toHaveTextContent(`taskId=${locatorTask.id}&page=1`);
    expect(search.mock.calls.map(([query]) => query.pageNumber)).toEqual([2, 1, 1]);

    fireEvent.click(screen.getByRole("button", { name: "Browser Back" }));
    expect(await screen.findByRole("row", { name: new RegExp(`^${locatorTask.requestNumber}`) })).toBeVisible();
    expect(screen.getByLabelText("Current query")).toBeEmptyDOMElement();
    expect(screen.queryByText("Escalated task")).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Browser Forward" }));
    await findHighlightedRow();
});

test("escalation locator revalidates and relocates a task that moves during URL correction", async () =>
{
    const search = vi.spyOn(reviewerManagementApi, "adminSearch")
        .mockResolvedValueOnce(locatorPage(1, false))
        .mockResolvedValueOnce(locatorPage(2, true))
        .mockResolvedValueOnce(locatorPage(2, false))
        .mockResolvedValueOnce(locatorPage(1, true))
        .mockResolvedValueOnce(locatorPage(1, true));
    render(<MemoryRouter initialEntries={[focusedUrl]}><LocatorNavigation /></MemoryRouter>);

    await findHighlightedRow();
    expect(screen.getByLabelText("Current query")).toHaveTextContent(/page=1$/);
    expect(search.mock.calls.map(([query]) => query.pageNumber)).toEqual([1, 2, 2, 1, 1]);
});

test("escalation locator reports a target that disappears during URL correction", async () =>
{
    const search = vi.spyOn(reviewerManagementApi, "adminSearch")
        .mockResolvedValueOnce(locatorPage(1, false))
        .mockResolvedValueOnce(locatorPage(2, true))
        .mockResolvedValueOnce(locatorPage(2, false))
        .mockResolvedValueOnce(locatorPage(1, false));
    render(<MemoryRouter initialEntries={[focusedUrl]}><EscalationsPage navigationPending={false} /></MemoryRouter>);

    expect(await screen.findByRole("alert")).toHaveTextContent(/unavailable or has been resolved/);
    expect(screen.queryByText("Escalated task")).not.toBeInTheDocument();
    expect(screen.queryByText(unrelatedTask.requestNumber)).not.toBeInTheDocument();
    expect(search.mock.calls.map(([query]) => query.pageNumber)).toEqual([1, 2, 2, 1]);
});

test("escalation locator distinguishes a follow-up request failure from an unavailable task", async () =>
{
    const search = vi.spyOn(reviewerManagementApi, "adminSearch")
        .mockResolvedValueOnce(locatorPage(1, false))
        .mockResolvedValueOnce(locatorPage(2, true))
        .mockRejectedValueOnce(new Error("Network error"))
        .mockResolvedValueOnce(locatorPage(2, true));
    render(<MemoryRouter initialEntries={[focusedUrl]}><EscalationsPage navigationPending={false} /></MemoryRouter>);

    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent("Could not complete this action. Please try again.");
    fireEvent.click(within(alert).getByRole("button", { name: "Retry" }));
    await findHighlightedRow();
    expect(search.mock.calls.map(([query]) => query.pageNumber)).toEqual([1, 2, 2, 2]);
});

test("escalation locator cancels a stale scan when filters exclude the task", async () =>
{
    let resolve!: (result: Awaited<ReturnType<typeof reviewerManagementApi.adminSearch>>) => void;
    const search = vi.spyOn(reviewerManagementApi, "adminSearch")
        .mockResolvedValueOnce(locatorPage(1, false))
        .mockImplementationOnce(() => new Promise((done) =>
        {
            resolve = done;
        }))
        .mockResolvedValue({ items: [], pagination: makePagination(0) });
    render(<MemoryRouter initialEntries={[focusedUrl]}><LocatorNavigation /></MemoryRouter>);

    await waitFor(() => expect(search).toHaveBeenCalledTimes(2));
    const signal = search.mock.calls[1]![1];
    fireEvent.change(screen.getByLabelText("Task status"), { target: { value: "WAITING" } });
    expect(await screen.findByRole("alert")).toHaveTextContent(/unavailable or has been resolved/);
    expect(screen.getByLabelText("Current query")).toHaveTextContent(`taskId=${locatorTask.id}&status=WAITING`);
    expect(signal?.aborted).toBe(true);
    expect(search.mock.calls[2]?.[0].search).toContainEqual({ name: "status", condition: "EQUAL", value: "WAITING" });

    await act(async () => resolve(locatorPage(2, true)));
    expect(screen.getByRole("alert")).toHaveTextContent(/unavailable or has been resolved/);
    expect(screen.queryByText("Escalated task")).not.toBeInTheDocument();
    expect(search).toHaveBeenCalledTimes(3);
});

test("escalation locator limits repeated queue movements and retry starts a new lookup", async () =>
{
    const search = vi.spyOn(reviewerManagementApi, "adminSearch")
        .mockResolvedValueOnce(locatorPage(1, false))
        .mockResolvedValueOnce(locatorPage(2, true))
        .mockResolvedValueOnce(locatorPage(2, false))
        .mockResolvedValueOnce(locatorPage(1, true))
        .mockResolvedValueOnce(locatorPage(1, false))
        .mockResolvedValueOnce(locatorPage(2, true))
        .mockResolvedValueOnce(locatorPage(1, false))
        .mockResolvedValueOnce(locatorPage(2, true))
        .mockResolvedValueOnce(locatorPage(2, true));
    render(<MemoryRouter initialEntries={[focusedUrl]}><LocatorNavigation /></MemoryRouter>);

    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent(/queue.*chang/i);
    expect(screen.getByLabelText("Current query")).toHaveTextContent(/page=1$/);
    expect(screen.queryByText("Escalated task")).not.toBeInTheDocument();
    expect(search.mock.calls.map(([query]) => query.pageNumber)).toEqual([1, 2, 2, 1, 1, 2]);

    fireEvent.click(within(alert).getByRole("button", { name: "Retry" }));
    await findHighlightedRow();
    expect(screen.getByLabelText("Current query")).toHaveTextContent(/page=2$/);
    expect(search.mock.calls.map(([query]) => query.pageNumber)).toEqual([1, 2, 2, 1, 1, 2, 1, 2, 2]);
});


function deferred<T>()
{
    let resolve!: (value: T) => void;
    let reject!: (reason: unknown) => void;
    const promise = new Promise<T>((done, fail) =>
    {
        resolve = done;
        reject = fail;
    });
    return { promise, resolve, reject };
}

test("LOC-16A pending Dashboard navigation wins over a late page-two locator response", async () =>
{
    const lookup = deferred<ReturnType<typeof locatorPage>>();
    const destination = deferred<null>();
    const search = vi.spyOn(reviewerManagementApi, "adminSearch")
        .mockResolvedValueOnce(locatorPage(1, false))
        .mockImplementationOnce(() => lookup.promise)
        .mockResolvedValue(locatorPage(2, true));
    const router = createMemoryRouter([
        { path: "/admin/escalations", element: <><Link to="/dashboard">Open Dashboard</Link><EscalationsRoute /></> },
        { path: "/dashboard", loader: () => destination.promise, element: <h1>Dashboard destination</h1> },
    ], { initialEntries: [focusedUrl] });
    const view = render(<RouterProvider router={router} />);
    try
    {
        await waitFor(() => expect(search).toHaveBeenCalledTimes(2));
        fireEvent.click(screen.getByRole("link", { name: "Open Dashboard" }));
        await waitFor(() => expect(search.mock.calls[1]![1]?.aborted).toBe(true));
        expect(router.state.navigation.state).toBe("loading");
        expect(router.state.navigation.location?.pathname).toBe("/dashboard");
        expect(router.state.location.pathname).toBe("/admin/escalations");
        await act(async () => lookup.resolve(locatorPage(2, true)));
        expect(router.state.navigation.location?.pathname).toBe("/dashboard");
        expect(router.state.location.search).toBe(new URL(focusedUrl, "http://localhost").search);
        expect(search).toHaveBeenCalledTimes(2);
        expect(search.mock.calls[1]![1]?.aborted).toBe(true);
        expect(screen.queryByText("Escalated task")).not.toBeInTheDocument();
        await act(async () => destination.resolve(null));
        expect(await screen.findByRole("heading", { name: "Dashboard destination" })).toBeVisible();
        expect(router.state.location.pathname).toBe("/dashboard");
    }
    finally
    {
        destination.resolve(null);
        view.unmount();
        router.dispose();
    }
});


const locatorRouters: ReturnType<typeof createMemoryRouter>[] = [];

afterEach(() =>
{
    for (const router of locatorRouters) router.dispose();
    locatorRouters.length = 0;
});

function renderPendingLocator(options: {
    queueLoader?: (url: string) => Promise<null> | null;
    destination?: Promise<null>;
} = {})
{
    const router = createMemoryRouter([
        {
            path: "/admin/escalations",
            loader: options.queueLoader ? ({ request }) => options.queueLoader!(request.url) : undefined,
            element: <><Link to="/dashboard">Open Dashboard</Link><EscalationsRoute /></>,
        },
        {
            path: "/dashboard",
            loader: () => options.destination ?? null,
            action: () => options.destination ?? null,
            element: <h1>Dashboard destination</h1>,
        },
    ], { initialEntries: [focusedUrl] });
    locatorRouters.push(router);
    render(<RouterProvider router={router} />);
    return router;
}

test.each([
    { pendingState: "loading", outcome: "success" },
    { pendingState: "loading", outcome: "failure" },
    { pendingState: "submitting", outcome: "success" },
    { pendingState: "submitting", outcome: "failure" },
])("LOC-16B/C/D $pendingState navigation aborts lookup and ignores late $outcome", async ({ pendingState, outcome }) =>
{
    const lookup = deferred<ReturnType<typeof locatorPage>>();
    const destination = deferred<null>();
    const search = vi.spyOn(reviewerManagementApi, "adminSearch")
        .mockResolvedValueOnce(locatorPage(1, false))
        .mockImplementationOnce(() => lookup.promise);
    const router = renderPendingLocator({ destination: destination.promise });
    await waitFor(() => expect(search).toHaveBeenCalledTimes(2));
    const signal = search.mock.calls[1]![1]!;
    if (pendingState === "loading")
    {
        fireEvent.click(screen.getByRole("link", { name: "Open Dashboard" }));
    }
    else
    {
        await act(async () =>
        {
            void router.navigate("/dashboard", { formMethod: "post", formData: new FormData() });
        });
    }
    await waitFor(() => expect(signal.aborted).toBe(true));
    expect(router.state.navigation.state).toBe(pendingState);
    expect(router.state.location.pathname).toBe("/admin/escalations");
    await act(async () =>
    {
        if (outcome === "success") lookup.resolve(locatorPage(2, true));
        else lookup.reject(new Error("Obsolete lookup failure"));
    });
    expect(router.state.navigation.state).toBe(pendingState);
    expect(router.state.navigation.location?.pathname).toBe("/dashboard");
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    expect(screen.queryByText("Escalated task")).not.toBeInTheDocument();
    expect(search).toHaveBeenCalledTimes(2);
    await act(async () => destination.resolve(null));
    expect(await screen.findByRole("heading", { name: "Dashboard destination" })).toBeVisible();
});

test("LOC-17 superseded pending navigation restarts verification of the current escalation URL", async () =>
{
    const lookup = deferred<ReturnType<typeof locatorPage>>();
    const destination = deferred<null>();
    const search = vi.spyOn(reviewerManagementApi, "adminSearch")
        .mockResolvedValueOnce(locatorPage(1, false))
        .mockImplementationOnce(() => lookup.promise)
        .mockResolvedValue(locatorPage(1, true));
    const router = renderPendingLocator({ destination: destination.promise });
    await waitFor(() => expect(search).toHaveBeenCalledTimes(2));
    const signal = search.mock.calls[1]![1]!;
    fireEvent.click(screen.getByRole("link", { name: "Open Dashboard" }));
    await waitFor(() => expect(signal.aborted).toBe(true));
    expect(router.state.navigation.state).toBe("loading");
    await act(async () =>
    {
        await router.navigate(focusedUrl);
    });
    await findHighlightedRow();
    expect(search.mock.calls.map(([query]) => query.pageNumber)).toEqual([1, 2, 1]);
    await act(async () =>
    {
        lookup.resolve(locatorPage(2, true));
        destination.resolve(null);
    });
    expect(router.state.location.pathname + router.state.location.search).toBe(focusedUrl);
    expect(router.state.navigation.state).toBe("idle");
    expect(search).toHaveBeenCalledTimes(3);
    await findHighlightedRow();
});

test("LOC-18 pending automatic replacement revalidates the exact UUID after its loader settles", async () =>
{
    const correction = deferred<null>();
    const search = vi.spyOn(reviewerManagementApi, "adminSearch")
        .mockResolvedValueOnce(locatorPage(1, false))
        .mockResolvedValueOnce(locatorPage(2, true))
        .mockResolvedValueOnce(locatorPage(2, true));
    const router = renderPendingLocator({ queueLoader: (url) => new URL(url).searchParams.has("page") ? correction.promise : null });
    // Router state changes before RouterProvider commits its transition and aborts the lookup.
    await waitFor(() => expect(search.mock.calls[1]?.[1]?.aborted).toBe(true));
    expect(router.state.navigation.state).toBe("loading");
    expect(router.state.historyAction).toBe("POP");
    expect(router.state.navigation.location?.search).toContain("page=2");
    expect(search).toHaveBeenCalledTimes(2);
    expect(search.mock.calls[1]![1]?.aborted).toBe(true);
    expect(screen.queryByText("Escalated task")).not.toBeInTheDocument();
    await act(async () => correction.resolve(null));
    await findHighlightedRow();
    expect(router.state.historyAction).toBe("REPLACE");
    expect(router.state.location.search).toContain("page=2");
    expect(search.mock.calls.map(([query]) => query.pageNumber)).toEqual([1, 2, 2]);
});

test("LOC-18 pending automatic replacements preserve the two-correction budget", async () =>
{
    const first = deferred<null>();
    const second = deferred<null>();
    const search = vi.spyOn(reviewerManagementApi, "adminSearch")
        .mockResolvedValueOnce(locatorPage(1, false))
        .mockResolvedValueOnce(locatorPage(2, true))
        .mockResolvedValueOnce(locatorPage(2, false))
        .mockResolvedValueOnce(locatorPage(1, true))
        .mockResolvedValueOnce(locatorPage(1, false))
        .mockResolvedValueOnce(locatorPage(2, true));
    let corrections = 0;
    const router = renderPendingLocator({ queueLoader: (url) =>
    {
        if (!new URL(url).searchParams.has("page")) return null;
        corrections++;
        return corrections === 1 ? first.promise : second.promise;
    } });
    await waitFor(() => expect(search.mock.calls[1]?.[1]?.aborted).toBe(true));
    expect(router.state.navigation.state).toBe("loading");
    expect(search).toHaveBeenCalledTimes(2);
    await act(async () => first.resolve(null));
    await waitFor(() =>
    {
        expect(search).toHaveBeenCalledTimes(4);
        expect(search.mock.calls[3]![1]?.aborted).toBe(true);
        expect(router.state.navigation.state).toBe("loading");
        expect(router.state.navigation.location?.search).toContain("page=1");
    });
    await act(async () => second.resolve(null));
    expect(await screen.findByRole("alert")).toHaveTextContent("The routing queue changed while locating this task. Please retry.");
    expect(corrections).toBe(2);
    expect(router.state.navigation.state).toBe("idle");
    expect(search.mock.calls.map(([query]) => query.pageNumber)).toEqual([1, 2, 2, 1, 1, 2]);
    expect(screen.queryByText("Escalated task")).not.toBeInTheDocument();
});

test("LOC-19 pending filter navigation cannot be replaced by an obsolete matching task", async () =>
{
    const lookup = deferred<ReturnType<typeof locatorPage>>();
    const filter = deferred<null>();
    const search = vi.spyOn(reviewerManagementApi, "adminSearch")
        .mockResolvedValueOnce(locatorPage(1, false))
        .mockImplementationOnce(() => lookup.promise)
        .mockResolvedValue({ items: [], pagination: makePagination(0) });
    const router = renderPendingLocator({ queueLoader: (url) => new URL(url).searchParams.has("status") ? filter.promise : null });
    await waitFor(() => expect(search).toHaveBeenCalledTimes(2));
    const signal = search.mock.calls[1]![1]!;
    fireEvent.change(screen.getByLabelText("Task status"), { target: { value: "WAITING" } });
    await waitFor(() => expect(signal.aborted).toBe(true));
    expect(router.state.navigation.state).toBe("loading");
    expect(router.state.navigation.location?.search).toContain("status=WAITING");
    expect(signal.aborted).toBe(true);
    await act(async () => lookup.resolve(locatorPage(2, true)));
    expect(router.state.navigation.location?.search).toContain("status=WAITING");
    expect(search).toHaveBeenCalledTimes(2);
    expect(screen.queryByText("Escalated task")).not.toBeInTheDocument();
    await act(async () => filter.resolve(null));
    expect(await screen.findByRole("alert")).toHaveTextContent(/unavailable or has been resolved/);
    expect(router.state.location.search).toContain("status=WAITING");
    expect(router.state.location.search).not.toContain("page=");
    expect(search).toHaveBeenCalledTimes(3);
    expect(search.mock.calls[2]![0].search).toContainEqual({ name: "status", condition: "EQUAL", value: "WAITING" });
});

test("ReassignDialog non-stale Cancel/Escape restores focus without refetching, while stale 409 Close-and-refresh and Escape still refetch", async () =>
{
    const actionableTask: AdminApprovalTaskSummary = {
        id: "40000000-0000-4000-8000-000000000002",
        requestId: "30000000-0000-4000-8000-000000000002",
        requestNumber: "REQ-2026-002",
        stageNumber: 1,
        status: "ACTIONABLE",
        assignedReviewer: { id: "50000000-0000-4000-8000-000000000001", displayName: "Primary Reviewer" },
        dueAt: "2026-12-01T02:30:00.000Z",
        overdue: true,
        version: 3,
        createdAt: "2026-11-30T02:30:00.000Z",
        updatedAt: "2026-11-30T02:30:00.000Z",
    };
    const adminSearch = vi.spyOn(reviewerManagementApi, "adminSearch").mockResolvedValue({
        items: [actionableTask],
        pagination: makePagination(1, 1, 20),
    });
    vi.spyOn(configurationService, "lookupConfiguration").mockResolvedValue({
        items: [{ id: "50000000-0000-4000-8000-000000000003", label: "Replacement Reviewer" }],
        pagination: makePagination(1, 1, 10),
    });
    vi.spyOn(reviewerManagementApi, "reassign").mockRejectedValue({ status: 409 });

    const user = userEvent.setup();
    render(
        <PreferencesProvider initialLanguage="en" detectClientLanguage={false}>
            <MemoryRouter initialEntries={["/admin/escalations"]}>
                <EscalationsPage navigationPending={false} />
            </MemoryRouter>
        </PreferencesProvider>,
    );

    expect(await screen.findAllByText("REQ-2026-002")).not.toHaveLength(0);
    expect(adminSearch).toHaveBeenCalledTimes(1);

    const reassignButton = screen.getAllByRole("button", { name: "Reassign reviewer" })[0]!;
    await user.click(reassignButton);
    let dialog = screen.getByRole("dialog", { name: "Reassign reviewer" });
    await user.click(within(dialog).getByRole("button", { name: "Cancel" }));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(reassignButton).toHaveFocus();
    expect(adminSearch).toHaveBeenCalledTimes(1);

    await user.click(reassignButton);
    dialog = screen.getByRole("dialog", { name: "Reassign reviewer" });
    fireEvent(dialog, new Event("cancel", { cancelable: true }));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(reassignButton).toHaveFocus();
    expect(adminSearch).toHaveBeenCalledTimes(1);

    await user.click(reassignButton);
    dialog = screen.getByRole("dialog", { name: "Reassign reviewer" });
    await user.click(within(dialog).getByRole("button", { name: "Choose reviewer" }));
    await user.click((await screen.findAllByRole("button", { name: "Select Replacement Reviewer" }))[0]!);
    fireEvent.change(within(dialog).getByLabelText("Reason (required)"), { target: { value: "Workload" } });
    await user.click(within(dialog).getByRole("button", { name: "Confirm reassignment" }));
    expect(await within(dialog).findByRole("alert")).toBeVisible();

    fireEvent(dialog, new Event("cancel", { cancelable: true }));
    await waitFor(() => expect(adminSearch).toHaveBeenCalledTimes(2));

    await user.click((await screen.findAllByRole("button", { name: "Reassign reviewer" }))[0]!);
    dialog = screen.getByRole("dialog", { name: "Reassign reviewer" });
    await user.click(within(dialog).getByRole("button", { name: "Choose reviewer" }));
    await user.click((await screen.findAllByRole("button", { name: "Select Replacement Reviewer" }))[0]!);
    fireEvent.change(within(dialog).getByLabelText("Reason (required)"), { target: { value: "Workload" } });
    await user.click(within(dialog).getByRole("button", { name: "Confirm reassignment" }));
    expect(await within(dialog).findByRole("alert")).toBeVisible();

    await user.click(within(dialog).getByRole("button", { name: "Close and refresh" }));
    await waitFor(() => expect(adminSearch).toHaveBeenCalledTimes(3));
});
