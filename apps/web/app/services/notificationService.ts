import { z } from "zod";
import {
    markAllReadResultSchema,
    notificationSchema,
    notificationSearchSchema,
    type MarkAllReadResult,
    type Notification,
} from "@workflow/contracts";
import { notificationsApi, type INotificationRequestOptions } from "~/api/notifications";
import { presentFailure } from "~/modules/requests/requestPresentation";

export interface INotificationDestination
{
    to: string;
    label: string;
}

/** Validates query shape and executes notification search for the active session. */
export function searchNotifications(input: unknown, options?: INotificationRequestOptions)
{
    const parsed = notificationSearchSchema.parse(input);
    return notificationsApi.search(parsed, options);
}

/** Marks a single notification read and validates the returned notification record. */
export async function markNotificationRead(id: string, options?: INotificationRequestOptions): Promise<Notification>
{
    const notificationId = z.uuid().parse(id);
    const updated = await notificationsApi.markRead(notificationId, options);
    return notificationSchema.parse(updated);
}

/** Marks all unread notifications read for the current recipient. */
export async function markAllNotificationsRead(options?: INotificationRequestOptions): Promise<MarkAllReadResult>
{
    const result = await notificationsApi.markAllRead(options);
    return markAllReadResultSchema.parse(result);
}

/** Maps transport or server errors to safe copy without leaking private details. */
export function notificationFailure(error: unknown, fallback = "Could not load notifications."): string
{
    return presentFailure(error, fallback).message;
}

/** Computes a safe UI navigation target based on notification kind and role boundaries. */
export function notificationDestination(notification: Notification): INotificationDestination | null
{
    if (notification.kind === "TASK_ESCALATED")
    {
        const to = notification.taskId
            ? `/admin/escalations?taskId=${encodeURIComponent(notification.taskId)}`
            : "/admin/escalations";
        return { to, label: "Open escalations" };
    }

    if (
        notification.kind === "TASK_ASSIGNED"
        || notification.kind === "TASK_REASSIGNED"
        || notification.kind === "TASK_OVERDUE_REMINDER"
    )
    {
        if (notification.taskId)
        {
            return { to: `/reviews/${encodeURIComponent(notification.taskId)}`, label: "Open review task" };
        }
        if (notification.requestId)
        {
            return { to: `/requests/${encodeURIComponent(notification.requestId)}`, label: "Open request" };
        }
        return null;
    }

    if (notification.kind === "REQUEST_WITHDRAWN")
    {
        return null;
    }

    if (notification.requestId)
    {
        return { to: `/requests/${encodeURIComponent(notification.requestId)}`, label: "View request" };
    }

    return null;
}
