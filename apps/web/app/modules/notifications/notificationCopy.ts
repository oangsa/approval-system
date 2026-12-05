import type { Notification } from "@workflow/contracts";
import { translate, type Locale } from "~/lib/i18n";

const patterns: Record<Notification["kind"], { title: RegExp; message: RegExp }> = {
    TASK_ASSIGNED: { title: /^Approval task assigned \((.+)\)$/, message: /^Request (.+) requires your Stage (\d+) approval review\.$/ },
    TASK_REASSIGNED: { title: /^Approval task reassigned \((.+)\)$/, message: /^Stage (\d+) approval task for (.+) has been reassigned to you\.$/ },
    REQUEST_APPROVED: { title: /^Request approved \((.+)\)$/, message: /^Your request (.+) has been approved\.$/ },
    REQUEST_REJECTED: { title: /^Request rejected \((.+)\)$/, message: /^Your request (.+) has been rejected\.$/ },
    REQUEST_RETURNED: { title: /^Request returned \((.+)\)$/, message: /^Your request (.+) was returned for revision\.$/ },
    REQUEST_WITHDRAWN: { title: /^Request withdrawn \((.+)\)$/, message: /^Request (.+) was withdrawn by the requester and no longer requires review\.$/ },
    TASK_OVERDUE_REMINDER: { title: /^Approval task overdue: (.+)$/, message: /^Stage (\d+) approval task for (.+) is past its SLA deadline\.$/ },
    TASK_ESCALATED: { title: /^SLA escalation: (.+)$/, message: /^Stage (\d+) approval task for (.+) is overdue and requires administrator attention\.$/ },
};

/** Translate only exact canonical title/message pairs; historical custom content stays intact. */
export function formatNotificationContent(notification: Notification, locale: Locale): { title: string; message: string }
{
    const { title, message, kind } = notification;
    if (locale === "en") return { title, message };
    const pattern = patterns[kind];
    const titleMatch = pattern.title.exec(title);
    const messageMatch = pattern.message.exec(message);
    if (!titleMatch || !messageMatch) return { title, message };
    const stageFirst = kind === "TASK_REASSIGNED" || kind === "TASK_OVERDUE_REMINDER" || kind === "TASK_ESCALATED";
    const label = messageMatch[stageFirst ? 2 : 1];
    const stage = messageMatch[stageFirst ? 1 : 2] ?? "";
    if (label === undefined || label !== titleMatch[1]) return { title, message };
    return {
        title: translate(locale, `notification.${kind}.title`, { label, stage }),
        message: translate(locale, `notification.${kind}.message`, { label, stage }),
    };
}
