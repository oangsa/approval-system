import { fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { expect, test, vi } from "vitest";
import { NotificationBell } from "../../app/modules/notifications/NotificationBell";
import { NotificationEntry } from "../../app/modules/notifications/NotificationEntry";
import { PreferencesProvider, usePreferences } from "../../app/modules/preferences/preferencesContext";

vi.mock("../../app/modules/notifications/NotificationProvider", () => ({
    useOptionalNotifications: () => ({ unreadCount: 3, previewItems: [], loading: false, error: "", pendingIds: [], markingAll: false, markAllRead: vi.fn() }),
}));

function LanguageSwitch()
{
    const { setLanguage } = usePreferences();
    return <button type="button" onClick={() => setLanguage("th")}>Thai</button>;
}

test("bell and nonempty entry react to explicit language selection", () =>
{
    render(<PreferencesProvider initialLanguage="en" detectClientLanguage={false}><MemoryRouter><LanguageSwitch /><NotificationBell /><NotificationEntry notification={{
        id: "1", kind: "TASK_ASSIGNED", title: "Approval task assigned (REQ-1)",
        message: "Request REQ-1 requires your Stage 2 approval review.", requestId: "2", taskId: "3",
        createdAt: "2026-12-01T02:30:00.000Z", readAt: null,
    }} onMarkRead={() =>
{}} /></MemoryRouter></PreferencesProvider>);
    expect(screen.getByRole("button", { name: "Notifications, 3 unread" })).toBeTruthy();
    expect(screen.getByText("Approval task assigned (REQ-1)")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Thai" }));
    expect(screen.getByRole("button", { name: "การแจ้งเตือนที่ยังไม่อ่าน 3 รายการ" })).toBeTruthy();
    expect(screen.getByText("ได้รับมอบหมายงานอนุมัติ (REQ-1)")).toBeTruthy();
    expect(screen.getByText("คุณได้รับมอบหมายให้พิจารณาคำขอ REQ-1 ในขั้นตอนที่ 2")).toBeTruthy();
    expect(screen.getByText(/กรุงเทพฯ/)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "การแจ้งเตือนที่ยังไม่อ่าน 3 รายการ" }));
    expect(screen.getByText("ยังไม่อ่าน 3 รายการ")).toBeTruthy();
});
