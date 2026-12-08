import { utcDateTimeSchema } from "./utcDateTime";
import { z } from "zod";

export const notificationKinds = [
    "TASK_ASSIGNED", "TASK_REASSIGNED", "REQUEST_APPROVED", "REQUEST_REJECTED",
    "REQUEST_RETURNED", "REQUEST_WITHDRAWN", "TASK_OVERDUE_REMINDER", "TASK_ESCALATED",
] as const;
export const notificationKindSchema = z.enum(notificationKinds);
export type NotificationKind = z.infer<typeof notificationKindSchema>;

export const notificationSchema = z.strictObject({
    id: z.uuid(),
    kind: notificationKindSchema,
    title: z.string(),
    message: z.string(),
    requestId: z.uuid().optional(),
    taskId: z.uuid().optional(),
    createdAt: utcDateTimeSchema,
    readAt: utcDateTimeSchema.nullable(),
});
export type Notification = z.infer<typeof notificationSchema>;

const notificationFilterSchema = z.union([
    z.strictObject({ name: z.literal("readAt"), condition: z.enum(["ISNULL", "ISNOTNULL"]) }),
    z.strictObject({ name: z.literal("createdAt"), condition: z.enum(["GREATER", "LESSER", "GREATEROREQUAL", "LESSEROREQUAL"]), value: utcDateTimeSchema }),
    z.strictObject({ name: z.literal("kind"), condition: z.literal("EQUAL"), value: notificationKindSchema }),
]);

export const notificationSearchSchema = z.strictObject({
    pageNumber: z.number().int().min(1).max(10000).default(1),
    pageSize: z.number().int().min(1).max(100).default(20),
    search: z.array(notificationFilterSchema).max(10).default([]),
    orderBy: z.enum(["createdAt desc", "createdAt asc"]).default("createdAt desc"),
});
export type NotificationSearch = z.infer<typeof notificationSearchSchema>;

export const markAllReadResultSchema = z.strictObject({ updatedCount: z.number().int().nonnegative() });
export type MarkAllReadResult = z.infer<typeof markAllReadResultSchema>;

export const slaProcessRequestSchema = z.strictObject({ batchSize: z.number().int().min(1).max(500).default(100) });
export type SlaProcessRequest = z.infer<typeof slaProcessRequestSchema>;

export const slaProcessResultSchema = z.strictObject({
    processedCount: z.number().int().nonnegative(),
    reminderCount: z.number().int().nonnegative(),
    escalationCount: z.number().int().nonnegative(),
});
export type SlaProcessResult = z.infer<typeof slaProcessResultSchema>;
