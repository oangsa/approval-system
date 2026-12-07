import { randomUUID } from "node:crypto";
import type { INotificationIntent } from "../../../Domains/Notifications/NotificationRules";
import type { Database } from "../Database";
import { notifications } from "../schema";

type Connection = Database["connection"];
type Transaction = Parameters<Parameters<Connection["transaction"]>[0]>[0];

export async function insertWorkflowNotifications(
    tx: Transaction,
    items: readonly INotificationIntent[],
    createdAt: Date,
): Promise<void>
{
    if (items.length === 0)
    {
        return;
    }

    const unique = new Map<string, INotificationIntent>();
    for (const item of items)
    {
        const compositeKey = `${item.recipientId}:${item.logicalEventKey}`;
        if (!unique.has(compositeKey))
        {
            unique.set(compositeKey, item);
        }
    }

    const rows = Array.from(unique.values(), (item) => ({
        id: randomUUID(),
        recipientId: item.recipientId,
        logicalEventKey: item.logicalEventKey,
        kind: item.kind,
        title: item.title,
        message: item.message,
        requestId: item.requestId,
        taskId: item.taskId,
        createdAt,
        readAt: null,
    }));

    await tx.insert(notifications)
        .values(rows)
        .onConflictDoNothing({ target: [notifications.recipientId, notifications.logicalEventKey] });
}
