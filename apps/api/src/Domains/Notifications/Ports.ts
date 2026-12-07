import type { MarkAllReadResult, Notification, NotificationSearch, paginationSchema } from "@workflow/contracts";
import type { z } from "zod";
import type { IActor } from "../Identity/Identity";

export interface INotificationRepository
{
    CurrentActor(actor: IActor): Promise<IActor>;
    Search(recipientId: string, query: NotificationSearch): Promise<{ items: Notification[]; pagination: z.infer<typeof paginationSchema> }>;
    MarkRead(recipientId: string, notificationId: string, now: Date): Promise<Notification | null>;
    MarkAllRead(recipientId: string, now: Date): Promise<MarkAllReadResult>;
}
export interface INotificationUnitOfWork
{
    Run<T>(operation: (repository: INotificationRepository) => Promise<T>): Promise<T>;
}
