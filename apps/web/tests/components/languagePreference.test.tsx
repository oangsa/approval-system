import { fireEvent, render, screen } from "@testing-library/react";
import { expect, test } from "vitest";
import type { Notification } from "@workflow/contracts";
import { formatNotificationContent } from "../../app/modules/notifications/notificationCopy";
import { useLanguagePreference } from "../../app/modules/preferences/languagePreference";
import { PreferencesProvider, usePreferences } from "../../app/modules/preferences/preferencesContext";

function Probe()
{
    const locale = useLanguagePreference();
    const { setLanguage } = usePreferences();
    return <button onClick={() => setLanguage("th")}>{locale}</button>;
}

test("notification consumers follow the shared language preference", () =>
{
    render(<PreferencesProvider initialLanguage="en"><Probe /></PreferencesProvider>);
    fireEvent.click(screen.getByRole("button", { name: "en" }));
    expect(screen.getByRole("button", { name: "th" })).toBeTruthy();
    expect(document.cookie).toContain("workflow_lang=th");
    document.cookie = "workflow_lang=; Max-Age=0; path=/";
});
const cases: Array<[Notification["kind"], string, string]> = [
    ["TASK_ASSIGNED", "Approval task assigned (REQ-1)", "Request REQ-1 requires your Stage 2 approval review."],
    ["TASK_REASSIGNED", "Approval task reassigned (REQ-1)", "Stage 2 approval task for REQ-1 has been reassigned to you."],
    ["REQUEST_APPROVED", "Request approved (REQ-1)", "Your request REQ-1 has been approved."],
    ["REQUEST_REJECTED", "Request rejected (REQ-1)", "Your request REQ-1 has been rejected."],
    ["REQUEST_RETURNED", "Request returned (REQ-1)", "Your request REQ-1 was returned for revision."],
    ["REQUEST_WITHDRAWN", "Request withdrawn (REQ-1)", "Request REQ-1 was withdrawn by the requester and no longer requires review."],
    ["TASK_OVERDUE_REMINDER", "Approval task overdue: REQ-1", "Stage 2 approval task for REQ-1 is past its SLA deadline."],
    ["TASK_ESCALATED", "SLA escalation: REQ-1", "Stage 2 approval task for REQ-1 is overdue and requires administrator attention."],
];

test.each(cases)("localizes canonical %s without changing English", (kind, title, message) =>
{
    const notification = { kind, title, message } as Notification;
    expect(formatNotificationContent(notification, "en")).toEqual({ title, message });
    const translated = formatNotificationContent(notification, "th");
    expect(translated.title).toContain("REQ-1");
    expect(translated.message).toContain("REQ-1");
    expect(translated.title).not.toBe(title);
    expect(translated.message).not.toBe(message);
    if (message.includes("Stage 2")) expect(translated.message).toContain("2");
    expect(formatNotificationContent({ ...notification, message: "Historical custom text" }, "th")).toEqual({ title, message: "Historical custom text" });
});
