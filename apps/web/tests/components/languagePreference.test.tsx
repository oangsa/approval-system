import { act, render, screen } from "@testing-library/react";
import { renderToString } from "react-dom/server";
import { afterEach, expect, test, vi } from "vitest";
import type { Notification } from "@workflow/contracts";
import { formatNotificationContent } from "../../app/modules/notifications/notificationCopy";
import { getEffectiveLocale, setLanguagePreference, useLanguagePreference } from "../../app/modules/preferences/languagePreference";

function Probe()
{
    return <span>{useLanguagePreference()}</span>;
}

afterEach(() =>
{
 localStorage.clear(); vi.restoreAllMocks();
});

test("preference overrides browser, persists, and updates subscribers and other tabs", () =>
{
    vi.spyOn(navigator, "languages", "get").mockReturnValue(["fr", "th-TH", "en"]);
    expect(getEffectiveLocale()).toBe("th");
    const view = render(<Probe />);
    act(() => setLanguagePreference("en"));
    expect(screen.getByText("en")).toBeTruthy();
    view.unmount();
    render(<Probe />);
    expect(screen.getByText("en")).toBeTruthy();
    act(() =>
{
 localStorage.setItem("languagePreference", "th"); window.dispatchEvent(new StorageEvent("storage", { key: "languagePreference", newValue: "th" }));
});
    expect(screen.getByText("th")).toBeTruthy();
    expect(renderToString(<Probe />)).toContain("en");
});

test("unsupported browser languages fall back and unavailable storage keeps the choice", () =>
{
    vi.spyOn(navigator, "languages", "get").mockReturnValue(["fr"]);
    expect(getEffectiveLocale()).toBe("en");
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() =>
{
 throw new Error("blocked");
});
    act(() => setLanguagePreference("th"));
    expect(getEffectiveLocale()).toBe("th");
    act(() => window.dispatchEvent(new StorageEvent("storage", { key: "languagePreference" })));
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

test("hydrates the English server snapshot before applying the saved language", async () =>
{
    localStorage.setItem("languagePreference", "th");
    const container = document.createElement("div");
    container.innerHTML = renderToString(<Probe />);
    document.body.appendChild(container);
    const { hydrateRoot } = await import("react-dom/client");
    const error = vi.spyOn(console, "error").mockImplementation(() => undefined);
    let root: ReturnType<typeof hydrateRoot>;
    await act(async () =>
{
 root = hydrateRoot(container, <Probe />);
});
    expect(container.textContent).toBe("th");
    expect(error).not.toHaveBeenCalled();
    await act(async () => root.unmount());
    container.remove();
});
