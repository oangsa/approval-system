import { act, fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { afterEach, expect, test, vi } from "vitest";
import { NotificationBell } from "../../app/modules/notifications/NotificationBell";
import { NotificationEntry } from "../../app/modules/notifications/NotificationEntry";
import { setLanguagePreference } from "../../app/modules/preferences/languagePreference";

vi.mock("../../app/modules/notifications/NotificationProvider", () => ({
    useOptionalNotifications: () => ({ unreadCount: 3, previewItems: [], loading: false, error: "", pendingIds: [], markingAll: false, markAllRead: vi.fn() }),
}));

afterEach(() => localStorage.clear());

test("bell and nonempty entry react to explicit language selection", () =>
{
    act(() => setLanguagePreference("en"));
    render(<MemoryRouter><NotificationBell /><NotificationEntry notification={{
        id: "1", kind: "TASK_ASSIGNED", title: "Approval task assigned (REQ-1)",
        message: "Request REQ-1 requires your Stage 2 approval review.", requestId: "2", taskId: "3",
        createdAt: "2026-12-01T02:30:00.000Z", readAt: null,
    }} onMarkRead={() =>
{}} /></MemoryRouter>);
    expect(screen.getByRole("button", { name: "Notifications, 3 unread" })).toBeTruthy();
    expect(screen.getByText("Approval task assigned (REQ-1)")).toBeTruthy();
    act(() => setLanguagePreference("th"));
    expect(screen.getByRole("button", { name: "การแจ้งเตือน ยังไม่อ่าน 3 รายการ" })).toBeTruthy();
    expect(screen.getByText("ได้รับมอบหมายงานอนุมัติ (REQ-1)")).toBeTruthy();
    expect(screen.getByText("คำขอ REQ-1 รอให้คุณตรวจสอบอนุมัติขั้นที่ 2")).toBeTruthy();
    expect(screen.getByText(/กรุงเทพฯ/)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "การแจ้งเตือน ยังไม่อ่าน 3 รายการ" }));
    expect(screen.getByText("ยังไม่อ่าน 3 รายการ")).toBeTruthy();
});
