import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { useEffect } from "react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import type { z } from "zod";
import { paginationSchema, type MarkAllReadResult, type Notification, type NotificationSearch, type UserSummary } from "@workflow/contracts";
import { notificationsApi } from "../../app/api/notifications";
import { NotificationBell } from "../../app/modules/notifications/NotificationBell";
import { NotificationProvider, useNotifications } from "../../app/modules/notifications/NotificationProvider";

const sessionState = vi.hoisted(() => ({
    status: "authenticated" as "idle" | "loading" | "authenticated" | "anonymous",
    generation: 1,
    user: {
        id: "10000000-0000-4000-8000-000000000001",
        displayName: "Ada Lovelace",
        email: "ada@example.test",
        roles: ["REVIEWER"],
        isActive: true,
        department: null,
    } as UserSummary | null,
}));

vi.mock("../../app/modules/auth/sessionContext", () => ({
    useSession: () => sessionState,
}));

function makeNotification(index: number, overrides: Partial<Notification> = {}): Notification
{
    const hex = String(index).padStart(12, "0");
    return {
        id: `20000000-0000-4000-8000-${hex}`,
        kind: "TASK_ASSIGNED",
        title: `Task assigned #${index}`,
        message: `Please review request #${index}.`,
        requestId: "30000000-0000-4000-8000-000000000001",
        taskId: `40000000-0000-4000-8000-${hex}`,
        createdAt: "2026-12-01T02:30:00.000Z",
        readAt: null,
        ...overrides,
    };
}

type Pagination = z.infer<typeof paginationSchema>;

function makePagination(totalCount: number, pageNumber = 1, pageSize = 5): Pagination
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

const originalVisibility = Object.getOwnPropertyDescriptor(document, "visibilityState");

function ReadStateProbe()
{
    const notifications = useNotifications();
    const { loadInbox } = notifications;
    useEffect(() =>
    {
        loadInbox({ filter: "all", pageNumber: 1, pageSize: 20 });
    }, [loadInbox]);
    return <div>
        <span data-testid="state">{JSON.stringify({ count: notifications.unreadCount, items: notifications.inboxItems, preview: notifications.previewItems, busy: notifications.markingAll, error: notifications.inboxError, bellError: notifications.error })}</span>
        <button onClick={() => void notifications.markAllRead()}>Mark all</button>
        <button onClick={notifications.retryInbox}>Retry inbox</button>
        <button onClick={() => void notifications.refresh()}>Refresh bell</button>
    </div>;
}

function setVisibility(value: DocumentVisibilityState): void
{
    Object.defineProperty(document, "visibilityState", { configurable: true, value });
}

beforeEach(() =>
{
    sessionState.status = "authenticated";
    sessionState.generation = 1;
    sessionState.user = {
        id: "10000000-0000-4000-8000-000000000001",
        displayName: "Ada Lovelace",
        email: "ada@example.test",
        roles: ["REVIEWER"],
        isActive: true,
        department: null,
    };
    setVisibility("visible");
});

afterEach(() =>
{
    vi.restoreAllMocks();
    vi.useRealTimers();
    if (originalVisibility)
    {
        Object.defineProperty(document, "visibilityState", originalVisibility);
    }
    else
    {
        Reflect.deleteProperty(document, "visibilityState");
    }
});

test("unread badge uses X-Pagination.totalCount rather than page 1 item count and caps display at 99+", async () =>
{
    const searchSpy = vi.spyOn(notificationsApi, "search").mockResolvedValue({
        items: [1, 2, 3, 4, 5].map((index) => makeNotification(index)),
        pagination: makePagination(42, 1, 5),
    });

    const view = render(
        <MemoryRouter>
            <NotificationProvider>
                <NotificationBell />
            </NotificationProvider>
        </MemoryRouter>,
    );

    const button = await screen.findByRole("button", { name: "Notifications, 42 unread" });
    expect(button).toHaveTextContent("42");
    expect(searchSpy).toHaveBeenCalledWith(
        { pageNumber: 1, pageSize: 5, search: [{ name: "readAt", condition: "ISNULL" }], orderBy: "createdAt desc" },
        expect.objectContaining({ generation: 1 }),
    );

    view.unmount();

    vi.spyOn(notificationsApi, "search").mockResolvedValue({
        items: [makeNotification(1)],
        pagination: makePagination(120, 1, 5),
    });

    render(
        <MemoryRouter>
            <NotificationProvider>
                <NotificationBell />
            </NotificationProvider>
        </MemoryRouter>,
    );

    const cappedButton = await screen.findByRole("button", { name: "Notifications, 120 unread" });
    expect(cappedButton).toHaveTextContent("99+");
});

test("polls every 45s while visible, pauses when hidden, and refreshes immediately when visibility returns", async () =>
{
    vi.useFakeTimers();
    let count = 1;
    const searchSpy = vi.spyOn(notificationsApi, "search").mockImplementation(async () => ({
        items: [makeNotification(count)],
        pagination: makePagination(count, 1, 5),
    }));

    render(
        <MemoryRouter>
            <NotificationProvider>
                <NotificationBell />
            </NotificationProvider>
        </MemoryRouter>,
    );

    await act(async () =>
    {
        await Promise.resolve();
    });
    expect(searchSpy).toHaveBeenCalledTimes(1);
    expect(screen.getByRole("button", { name: "Notifications, 1 unread" })).toBeInTheDocument();

    count = 2;
    await act(async () =>
    {
        await vi.advanceTimersByTimeAsync(45_000);
    });
    expect(searchSpy).toHaveBeenCalledTimes(2);
    expect(screen.getByRole("button", { name: "Notifications, 2 unread" })).toBeInTheDocument();

    setVisibility("hidden");
    act(() =>
    {
        document.dispatchEvent(new Event("visibilitychange"));
    });

    await act(async () =>
    {
        await vi.advanceTimersByTimeAsync(135_000);
    });
    expect(searchSpy).toHaveBeenCalledTimes(2);

    count = 5;
    setVisibility("visible");
    await act(async () =>
    {
        document.dispatchEvent(new Event("visibilitychange"));
        await Promise.resolve();
    });
    expect(searchSpy).toHaveBeenCalledTimes(3);
    expect(screen.getByRole("button", { name: "Notifications, 5 unread" })).toBeInTheDocument();
});

test("EC-12 older in-flight poll resolving after markAllRead or markRead does not restore stale unread badge", async () =>
{
    const pendingPolls: { resolve(value: { items: Notification[]; pagination: Pagination }): void; body: NotificationSearch }[] = [];
    let callNumber = 0;

    vi.spyOn(notificationsApi, "search").mockImplementation((body) =>
    {
        callNumber += 1;
        if (callNumber === 1)
        {
            return Promise.resolve({
                items: [makeNotification(1), makeNotification(2), makeNotification(3)],
                pagination: makePagination(3, 1, 5),
            });
        }
        return new Promise((resolve) =>
        {
            pendingPolls.push({ resolve, body });
        });
    });

    const markAllSpy = vi.spyOn(notificationsApi, "markAllRead").mockResolvedValue({ updatedCount: 3 } satisfies MarkAllReadResult);

    render(
        <MemoryRouter>
            <NotificationProvider pollIntervalMs={45_000}>
                <NotificationBell />
            </NotificationProvider>
        </MemoryRouter>,
    );

    const trigger = await screen.findByRole("button", { name: "Notifications, 3 unread" });

    // Trigger a second poll that stays in flight while user marks all read
    setVisibility("visible");
    act(() =>
    {
        document.dispatchEvent(new Event("visibilitychange"));
    });
    await waitFor(() => expect(pendingPolls).toHaveLength(1));

    fireEvent.click(trigger);
    const region = screen.getByRole("region", { name: "Notifications" });
    fireEvent.click(within(region).getByRole("button", { name: "Mark all as read" }));

    await waitFor(() => expect(markAllSpy).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(pendingPolls).toHaveLength(2));
    await act(async () => pendingPolls[1]?.resolve({ items: [], pagination: makePagination(0) }));
    await waitFor(() => expect(screen.getByRole("button", { name: "Notifications" })).toBeInTheDocument());

    // Now the older poll resolves with stale unreadCount: 3
    await act(async () =>
    {
        pendingPolls[0]?.resolve({
            items: [makeNotification(1), makeNotification(2), makeNotification(3)],
            pagination: makePagination(3, 1, 5),
        });
    });

    expect(screen.getByRole("button", { name: "Notifications" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /3 unread/ })).not.toBeInTheDocument();
});

test("EC-11 / E2E-15 account switch or logout aborts old poll and ignores late response", async () =>
{
    const pending: { signal?: AbortSignal; resolve(value: { items: Notification[]; pagination: Pagination }): void }[] = [];
    vi.spyOn(notificationsApi, "search").mockImplementation((_body, options) =>
        new Promise((resolve) =>
        {
            pending.push({ signal: options?.signal, resolve });
        }),
    );

    const view = render(
        <MemoryRouter>
            <NotificationProvider>
                <NotificationBell />
            </NotificationProvider>
        </MemoryRouter>,
    );

    await waitFor(() => expect(pending).toHaveLength(1));

    // Switch account mid-flight
    sessionState.generation = 2;
    sessionState.user = {
        id: "10000000-0000-4000-8000-000000000002",
        displayName: "Grace Hopper",
        email: "grace@example.test",
        roles: ["REQUESTER"],
        isActive: true,
        department: null,
    };
    view.rerender(
        <MemoryRouter>
            <NotificationProvider>
                <NotificationBell />
            </NotificationProvider>
        </MemoryRouter>,
    );

    expect(pending[0]?.signal?.aborted).toBe(true);
    await waitFor(() => expect(pending).toHaveLength(2));

    // Old user's late response resolves with 9 unread items
    await act(async () =>
    {
        pending[0]?.resolve({
            items: [makeNotification(1, { title: "Old user secret" })],
            pagination: makePagination(9, 1, 5),
        });
    });

    expect(screen.getByRole("button", { name: "Notifications" })).toBeInTheDocument();
    expect(screen.queryByText("Old user secret")).not.toBeInTheDocument();

    // New user's response resolves cleanly
    await act(async () =>
    {
        pending[1]?.resolve({
            items: [makeNotification(10, { title: "New user task" })],
            pagination: makePagination(1, 1, 5),
        });
    });

    expect(screen.getByRole("button", { name: "Notifications, 1 unread" })).toBeInTheDocument();

    // Logout clears state immediately
    sessionState.status = "anonymous";
    sessionState.user = null;
    sessionState.generation = 3;
    view.rerender(
        <MemoryRouter>
            <NotificationProvider>
                <NotificationBell />
            </NotificationProvider>
        </MemoryRouter>,
    );

    expect(screen.getByRole("button", { name: "Notifications" })).toBeInTheDocument();
});

test("popover closes on Escape and outside pointer and links to /notifications", async () =>
{
    vi.spyOn(notificationsApi, "search").mockResolvedValue({
        items: [],
        pagination: makePagination(0, 1, 5),
    });

    render(
        <MemoryRouter>
            <div>
                <span>Outside area</span>
                <NotificationProvider>
                    <NotificationBell />
                </NotificationProvider>
            </div>
        </MemoryRouter>,
    );

    const trigger = await screen.findByRole("button", { name: "Notifications" });
    fireEvent.click(trigger);

    const region = screen.getByRole("region", { name: "Notifications" });
    expect(within(region).getByText("No unread notifications.")).toBeVisible();
    expect(within(region).getByRole("link", { name: "View all notifications" })).toHaveAttribute("href", "/notifications");

    fireEvent.keyDown(document, { key: "Escape" });
    expect(screen.queryByRole("region", { name: "Notifications" })).not.toBeInTheDocument();
    expect(trigger).toHaveFocus();

    fireEvent.click(trigger);
    expect(screen.getByRole("region", { name: "Notifications" })).toBeInTheDocument();

    fireEvent.pointerDown(screen.getByText("Outside area"));
    expect(screen.queryByRole("region", { name: "Notifications" })).not.toBeInTheDocument();
});

test("outside pointer dismissal does not steal focus, while Escape restores it", async () =>
{
    vi.spyOn(notificationsApi, "search").mockResolvedValue({ items: [], pagination: makePagination(0) });
    render(<MemoryRouter><button>Outside</button><NotificationProvider><NotificationBell /></NotificationProvider></MemoryRouter>);
    const trigger = await screen.findByRole("button", { name: "Notifications" });
    fireEvent.click(trigger);
    const outside = screen.getByRole("button", { name: "Outside" });
    outside.focus();
    fireEvent.pointerDown(outside);
    expect(outside).toHaveFocus();
    fireEvent.click(trigger);
    outside.focus();
    fireEvent.keyDown(document, { key: "Escape" });
    expect(trigger).toHaveFocus();
});

test.each(["single", "all"])("polls cannot restore stale state while %s mutation is pending", async (kind) =>
{
    let finish!: () => void;
    const pending = new Promise<void>((resolve) =>
{
        finish = resolve;
});
    let unread = true;
    const search = vi.spyOn(notificationsApi, "search").mockImplementation(async () => ({
        items: unread ? [makeNotification(1)] : [], pagination: makePagination(unread ? 1 : 0),
    }));
    vi.spyOn(notificationsApi, "markRead").mockImplementation(async () =>
    {
        await pending;
        unread = false;
        return makeNotification(1, { readAt: "2026-12-01T05:00:00.000Z" });
    });
    vi.spyOn(notificationsApi, "markAllRead").mockImplementation(async () =>
    {
        await pending;
        unread = false;
        return { updatedCount: 1 };
    });
    render(<MemoryRouter><NotificationProvider><NotificationBell /></NotificationProvider></MemoryRouter>);
    fireEvent.click(await screen.findByRole("button", { name: "Notifications, 1 unread" }));
    fireEvent.click(screen.getByRole("button", { name: kind === "all" ? "Mark all as read" : "Mark read" }));
    const calls = search.mock.calls.length;
    act(() => document.dispatchEvent(new Event("visibilitychange")));
    expect(search).toHaveBeenCalledTimes(calls);
    await act(async () => finish());
    await waitFor(() => expect(screen.getByRole("button", { name: "Notifications" })).toBeInTheDocument());
    await waitFor(() => expect(search.mock.calls.length).toBeGreaterThan(calls));
});

test("overlapping single and mark-all mutations defer polling until both settle", async () =>
{
    let finishSingle!: () => void;
    let finishAll!: () => void;
    const single = new Promise<void>((resolve) =>
    {
        finishSingle = resolve;
    });
    const all = new Promise<void>((resolve) =>
    {
        finishAll = resolve;
    });
    let settled = false;
    const search = vi.spyOn(notificationsApi, "search").mockImplementation(async () => ({
        items: settled ? [] : [makeNotification(1), makeNotification(2)], pagination: makePagination(settled ? 0 : 2),
    }));
    vi.spyOn(notificationsApi, "markRead").mockImplementation(async () =>
    {
        await single;
        return makeNotification(1, { readAt: "2026-12-01T05:00:00.000Z" });
    });
    vi.spyOn(notificationsApi, "markAllRead").mockImplementation(async () =>
    {
        await all;
        return { updatedCount: 2 };
    });
    render(<MemoryRouter><NotificationProvider><NotificationBell /></NotificationProvider></MemoryRouter>);
    fireEvent.click(await screen.findByRole("button", { name: "Notifications, 2 unread" }));
    fireEvent.click(screen.getAllByRole("button", { name: "Mark read" })[0]!);
    fireEvent.click(screen.getByRole("button", { name: "Mark all as read" }));
    const calls = search.mock.calls.length;
    await act(async () => finishAll());
    act(() => document.dispatchEvent(new Event("visibilitychange")));
    expect(search).toHaveBeenCalledTimes(calls);
    settled = true;
    await act(async () => finishSingle());
    await waitFor(() => expect(search.mock.calls.length).toBeGreaterThan(calls));
    expect(await screen.findByRole("button", { name: "Notifications" })).toBeInTheDocument();
});

test("mark-all retains cached state until both searches settle and retry restores server timestamps", async () =>
{
    const original = makeNotification(1);
    const timestamp = "2026-12-01T05:00:00.000Z";
    let afterMutation = false;
    let resolveBell!: (value: { items: Notification[]; pagination: Pagination }) => void;
    let rejectInbox!: (reason: Error) => void;
    vi.spyOn(notificationsApi, "search").mockImplementation((query) =>
    {
        if (!afterMutation) return Promise.resolve({ items: [original], pagination: makePagination(1, 1, query.pageSize) });
        if (query.pageSize === 5) return new Promise((resolve) =>
        {
            resolveBell = resolve;
        });
        return new Promise((_resolve, reject) =>
        {
            rejectInbox = reject;
        });
    });
    vi.spyOn(notificationsApi, "markAllRead").mockImplementation(async () =>
    {
        afterMutation = true;
        return { updatedCount: 1 };
    });
    render(<NotificationProvider><ReadStateProbe /></NotificationProvider>);
    await waitFor(() => expect(screen.getByTestId("state")).toHaveTextContent('"count":1'));
    await waitFor(() => expect(screen.getByTestId("state")).toHaveTextContent(original.id));
    fireEvent.click(screen.getByRole("button", { name: "Mark all" }));
    await waitFor(() => expect(resolveBell).toBeDefined());
    expect(screen.getByTestId("state")).toHaveTextContent('"readAt":null');
    expect(screen.getByTestId("state")).toHaveTextContent('"count":1');
    expect(screen.getByTestId("state")).toHaveTextContent('"busy":true');
    await act(async () => resolveBell({ items: [], pagination: makePagination(0) }));
    expect(screen.getByTestId("state")).toHaveTextContent('"busy":true');
    await act(async () => rejectInbox(new Error("offline")));
    await waitFor(() => expect(screen.getByTestId("state")).toHaveTextContent('"busy":false'));
    expect(screen.getByTestId("state")).toHaveTextContent('"readAt":null');
    expect(screen.getByTestId("state")).toHaveTextContent("Could not load notifications.");
    vi.spyOn(notificationsApi, "search").mockResolvedValue({ items: [{ ...original, readAt: timestamp }], pagination: makePagination(1, 1, 20) });
    fireEvent.click(screen.getByRole("button", { name: "Retry inbox" }));
    await waitFor(() => expect(screen.getByTestId("state")).toHaveTextContent(timestamp));
    expect(screen.getByTestId("state")).toHaveTextContent('"error":""');
});


test("withdrawal in the bell remains readable and markable without a request link", async () =>
{
    const withdrawal = makeNotification(1, { kind: "REQUEST_WITHDRAWN", title: "Request withdrawn" });
    vi.spyOn(notificationsApi, "search").mockResolvedValue({ items: [withdrawal], pagination: makePagination(1) });
    const markRead = vi.spyOn(notificationsApi, "markRead").mockResolvedValue({ ...withdrawal, readAt: "2026-12-01T05:00:00.000Z" });
    render(<MemoryRouter><NotificationProvider><NotificationBell /></NotificationProvider></MemoryRouter>);

    fireEvent.click(await screen.findByRole("button", { name: "Notifications, 1 unread" }));
    const entry = screen.getByText("Request withdrawn").closest("article")!;
    expect(within(entry).queryByRole("link")).not.toBeInTheDocument();
    fireEvent.click(within(entry).getByRole("button", { name: "Mark read" }));
    await waitFor(() => expect(markRead).toHaveBeenCalledWith(withdrawal.id, expect.anything()));
});


test("bell retains cached unread items and exposes retry after reconciliation fails", async () =>
{
    let call = 0;
    let resolveRetry!: (value: { items: Notification[]; pagination: Pagination }) => void;
    const search = vi.spyOn(notificationsApi, "search").mockImplementation(() =>
    {
        call += 1;
        if (call === 1) return Promise.resolve({ items: [makeNotification(1)], pagination: makePagination(1) });
        if (call === 2) return Promise.reject(new Error("offline"));
        return new Promise((resolve) =>
        {
            resolveRetry = resolve;
        });
    });
    const mutation = vi.spyOn(notificationsApi, "markAllRead").mockResolvedValue({ updatedCount: 1 });
    render(<MemoryRouter><NotificationProvider><NotificationBell /></NotificationProvider></MemoryRouter>);
    fireEvent.click(await screen.findByRole("button", { name: "Notifications, 1 unread" }));
    fireEvent.click(screen.getByRole("button", { name: "Mark all as read" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Could not load notifications.");
    expect(screen.getByText("Task assigned #1")).toBeVisible();
    expect(screen.getByRole("button", { name: "Notifications, 1 unread" })).toBeVisible();
    expect(screen.getByRole("button", { name: "Mark all as read" })).toBeEnabled();
    fireEvent.click(screen.getByRole("button", { name: "Retry" }));
    await waitFor(() => expect(resolveRetry).toBeDefined());
    expect(screen.getByText("Task assigned #1")).toBeVisible();
    expect(mutation).toHaveBeenCalledTimes(1);
    expect(search).toHaveBeenCalledTimes(3);
    await act(async () => resolveRetry({ items: [makeNotification(2)], pagination: makePagination(2) }));
    expect(screen.getByText("Task assigned #2")).toBeVisible();
    expect(screen.queryByText("Task assigned #1")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Notifications, 2 unread" })).toBeVisible();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
});


test.each(["success", "failure"])("late mark-all %s after logout cannot restore old state", async (outcome) =>
{
    let resolveMutation!: (value: MarkAllReadResult) => void;
    let rejectMutation!: (reason: Error) => void;
    const search = vi.spyOn(notificationsApi, "search").mockResolvedValue({ items: [makeNotification(1)], pagination: makePagination(1) });
    vi.spyOn(notificationsApi, "markAllRead").mockImplementation(() => new Promise((resolve, reject) =>
    {
        resolveMutation = resolve;
        rejectMutation = reject;
    }));
    const view = render(<NotificationProvider><ReadStateProbe /></NotificationProvider>);
    await waitFor(() => expect(screen.getByTestId("state")).toHaveTextContent(makeNotification(1).id));
    fireEvent.click(screen.getByRole("button", { name: "Mark all" }));
    expect(screen.getByTestId("state")).toHaveTextContent('"busy":true');
    sessionState.status = "anonymous";
    sessionState.user = null;
    sessionState.generation += 1;
    view.rerender(<NotificationProvider><ReadStateProbe /></NotificationProvider>);
    const calls = search.mock.calls.length;
    await act(async () =>
    {
        if (outcome === "success") resolveMutation({ updatedCount: 1 });
        else rejectMutation(new Error("offline"));
    });
    expect(JSON.parse(screen.getByTestId("state").textContent!)).toEqual({ count: 0, items: [], preview: [], busy: false, error: "", bellError: "" });
    expect(search).toHaveBeenCalledTimes(calls);
});

test("superseded reconciliation waits for replacement bell and inbox searches", async () =>
{
    type Result = { items: Notification[]; pagination: Pagination };
    const pending: { size: number; signal?: AbortSignal; resolve(value: Result): void }[] = [];
    let initial = true;
    vi.spyOn(notificationsApi, "search").mockImplementation((query, options) =>
    {
        if (initial) return Promise.resolve({ items: [makeNotification(1)], pagination: makePagination(1, 1, query.pageSize) });
        return new Promise((resolve) => pending.push({ size: query.pageSize, signal: options?.signal, resolve }));
    });
    vi.spyOn(notificationsApi, "markAllRead").mockImplementation(async () =>
    {
        initial = false;
        return { updatedCount: 1 };
    });
    render(<NotificationProvider><ReadStateProbe /></NotificationProvider>);
    await waitFor(() => expect(screen.getByTestId("state")).toHaveTextContent(makeNotification(1).id));
    fireEvent.click(screen.getByRole("button", { name: "Mark all" }));
    await waitFor(() => expect(pending).toHaveLength(2));
    fireEvent.click(screen.getByRole("button", { name: "Refresh bell" }));
    await waitFor(() => expect(pending).toHaveLength(3));
    expect(pending[0]?.signal?.aborted).toBe(true);
    await act(async () =>
    {
        pending[0]!.resolve({ items: [makeNotification(9)], pagination: makePagination(9) });
        pending[1]!.resolve({ items: [makeNotification(9)], pagination: makePagination(9, 1, 20) });
    });
    await waitFor(() => expect(pending).toHaveLength(5));
    expect(screen.getByTestId("state")).toHaveTextContent('"busy":true');
    await act(async () => pending[2]!.resolve({ items: [makeNotification(9)], pagination: makePagination(9) }));
    await act(async () => pending[3]!.resolve({ items: [], pagination: makePagination(0) }));
    expect(screen.getByTestId("state")).toHaveTextContent('"busy":true');
    const timestamp = "2026-12-01T05:00:00.000Z";
    await act(async () => pending[4]!.resolve({ items: [makeNotification(1, { readAt: timestamp })], pagination: makePagination(1, 1, 20) }));
    await waitFor(() => expect(screen.getByTestId("state")).toHaveTextContent('"busy":false'));
    const state = JSON.parse(screen.getByTestId("state").textContent!);
    expect(state.count).toBe(0);
    expect(state.preview).toEqual([]);
    expect(state.items).toEqual([makeNotification(1, { readAt: timestamp })]);
});
