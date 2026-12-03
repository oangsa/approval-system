import { z } from "zod";
import {
    markAllReadResultSchema,
    notificationSchema,
    type MarkAllReadResult,
    type Notification,
    type NotificationSearch,
} from "@workflow/contracts";
import { httpFor, httpPageFor } from "./http";

export interface INotificationRequestOptions
{
    signal?: AbortSignal;
    generation?: number;
}

export const notificationsApi = {
    search: (body: NotificationSearch, options?: INotificationRequestOptions) =>
        httpPageFor("/v1/notifications/search", z.array(notificationSchema), {
            method: "POST",
            body,
            signal: options?.signal,
            generation: options?.generation,
        }),
    markRead: (id: string, options?: INotificationRequestOptions): Promise<Notification> =>
        httpFor(`/v1/notifications/${encodeURIComponent(id)}/read`, notificationSchema, {
            method: "PATCH",
            signal: options?.signal,
            generation: options?.generation,
        }),
    markAllRead: (options?: INotificationRequestOptions): Promise<MarkAllReadResult> =>
        httpFor("/v1/notifications/mark-all-read", markAllReadResultSchema, {
            method: "POST",
            signal: options?.signal,
            generation: options?.generation,
        }),
};

export function searchNotifications(query: NotificationSearch, options?: INotificationRequestOptions)
{
    return notificationsApi.search(query, options);
}

export function markNotificationRead(id: string, options?: INotificationRequestOptions): Promise<Notification>
{
    return notificationsApi.markRead(id, options);
}

export function markAllNotificationsRead(options?: INotificationRequestOptions): Promise<MarkAllReadResult>
{
    return notificationsApi.markAllRead(options);
}
