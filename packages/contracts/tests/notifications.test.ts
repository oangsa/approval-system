import { describe, expect, test } from "vitest";
import {
    markAllReadResultSchema,
    notificationKindSchema,
    notificationKinds,
    notificationSchema,
    notificationSearchSchema,
    slaProcessRequestSchema,
    slaProcessResultSchema,
} from "../src";

const validUuid = "11111111-1111-4111-8111-111111111111";
const validTaskUuid = "22222222-2222-4222-8222-222222222222";
const utcTimestamp = "2026-11-02T09:00:00.000Z";

describe("notification contracts", () =>
{
    test("notificationSchema accepts all 8 B01 kinds and rejects internal or malformed fields", () =>
    {
        expect(notificationKinds).toEqual([
            "TASK_ASSIGNED",
            "TASK_REASSIGNED",
            "REQUEST_APPROVED",
            "REQUEST_REJECTED",
            "REQUEST_RETURNED",
            "REQUEST_WITHDRAWN",
            "TASK_OVERDUE_REMINDER",
            "TASK_ESCALATED",
        ]);

        for (const kind of notificationKinds)
        {
            expect(notificationKindSchema.safeParse(kind).success).toBe(true);
            const parsed = notificationSchema.parse({
                id: validUuid,
                kind,
                title: "Approval update",
                message: "Request REQ-00000001 status updated.",
                requestId: validUuid,
                taskId: validTaskUuid,
                createdAt: utcTimestamp,
                readAt: null,
            });
            expect(parsed.kind).toBe(kind);
        }

        const minimal = notificationSchema.parse({
            id: validUuid,
            kind: "REQUEST_APPROVED",
            title: "Approved",
            message: "Your request was approved.",
            createdAt: utcTimestamp,
            readAt: utcTimestamp,
        });
        expect(minimal.requestId).toBeUndefined();
        expect(minimal.taskId).toBeUndefined();

        for (const invalid of [
            {
                id: validUuid,
                kind: "TASK_ASSIGNED",
                title: "Assigned",
                message: "Assigned",
                createdAt: utcTimestamp,
                readAt: null,
                recipientId: validUuid,
            },
            {
                id: validUuid,
                kind: "TASK_ASSIGNED",
                title: "Assigned",
                message: "Assigned",
                createdAt: utcTimestamp,
                readAt: null,
                logicalEventKey: "task-assigned:1",
            },
            {
                id: "not-a-uuid",
                kind: "TASK_ASSIGNED",
                title: "Assigned",
                message: "Assigned",
                createdAt: utcTimestamp,
                readAt: null,
            },
            {
                id: validUuid,
                kind: "UNKNOWN_KIND",
                title: "Assigned",
                message: "Assigned",
                createdAt: utcTimestamp,
                readAt: null,
            },
            {
                id: validUuid,
                kind: "TASK_ASSIGNED",
                title: "Assigned",
                message: "Assigned",
                createdAt: "2026-11-02T09:00:00+07:00",
                readAt: null,
            },
        ])
        {
            expect(notificationSchema.safeParse(invalid).success).toBe(false);
        }
    });

    test("notificationSearchSchema enforces B05 allowlist, defaults, and rejects disallowed fields/operators", () =>
    {
        expect(notificationSearchSchema.parse({})).toEqual({
            pageNumber: 1,
            pageSize: 20,
            search: [],
            orderBy: "createdAt desc",
        });

        const validSearch = notificationSearchSchema.parse({
            pageNumber: 2,
            pageSize: 50,
            orderBy: "createdAt asc",
            search: [
                { name: "readAt", condition: "ISNULL" },
                { name: "readAt", condition: "ISNOTNULL" },
                { name: "createdAt", condition: "GREATER", value: utcTimestamp },
                { name: "createdAt", condition: "LESSER", value: utcTimestamp },
                { name: "createdAt", condition: "GREATEROREQUAL", value: utcTimestamp },
                { name: "createdAt", condition: "LESSEROREQUAL", value: utcTimestamp },
                { name: "kind", condition: "EQUAL", value: "TASK_ESCALATED" },
            ],
        });
        expect(validSearch.search).toHaveLength(7);

        for (const invalid of [
            { search: [{ name: "recipientId", condition: "EQUAL", value: validUuid }] },
            { search: [{ name: "logicalEventKey", condition: "EQUAL", value: "k" }] },
            { search: [{ name: "title", condition: "CONTAINS", value: "REQ" }] },
            { search: [{ name: "readAt", condition: "EQUAL", value: utcTimestamp }] },
            { search: [{ name: "readAt", condition: "ISNULL", value: null }] },
            { search: [{ name: "createdAt", condition: "EQUAL", value: utcTimestamp }] },
            { search: [{ name: "createdAt", condition: "GREATER", value: "2026-11-02T09:00:00+07:00" }] },
            { search: [{ name: "kind", condition: "NOTEQUAL", value: "TASK_ASSIGNED" }] },
            { search: [{ name: "kind", condition: "EQUAL", value: "INVALID" }] },
            { searchTerm: { name: "title", value: "REQ" } },
            { pageSize: 101 },
            { pageSize: 0 },
            { pageNumber: 0 },
            { pageNumber: 10001 },
            { orderBy: "readAt desc" },
            { orderBy: "title asc" },
            { search: Array.from({ length: 11 }, () => ({ name: "readAt", condition: "ISNULL" })) },
        ])
        {
            expect(notificationSearchSchema.safeParse(invalid).success).toBe(false);
        }
    });

    test("markAllReadResultSchema, slaProcessRequestSchema, and slaProcessResultSchema validate bounds", () =>
    {
        expect(markAllReadResultSchema.parse({ updatedCount: 0 })).toEqual({ updatedCount: 0 });
        expect(markAllReadResultSchema.parse({ updatedCount: 4 })).toEqual({ updatedCount: 4 });
        expect(markAllReadResultSchema.safeParse({ updatedCount: -1 }).success).toBe(false);
        expect(markAllReadResultSchema.safeParse({ updatedCount: 1.5 }).success).toBe(false);
        expect(markAllReadResultSchema.safeParse({ updatedCount: 1, extra: true }).success).toBe(false);

        expect(slaProcessRequestSchema.parse({})).toEqual({ batchSize: 100 });
        expect(slaProcessRequestSchema.parse({ batchSize: 1 })).toEqual({ batchSize: 1 });
        expect(slaProcessRequestSchema.parse({ batchSize: 500 })).toEqual({ batchSize: 500 });
        expect(slaProcessRequestSchema.safeParse({ batchSize: 0 }).success).toBe(false);
        expect(slaProcessRequestSchema.safeParse({ batchSize: 501 }).success).toBe(false);
        expect(slaProcessRequestSchema.safeParse({ batchSize: 10.5 }).success).toBe(false);
        expect(slaProcessRequestSchema.safeParse({ batchSize: 10, unknown: true }).success).toBe(false);

        expect(slaProcessResultSchema.parse({ processedCount: 0, reminderCount: 0, escalationCount: 0 })).toEqual({
            processedCount: 0,
            reminderCount: 0,
            escalationCount: 0,
        });
        expect(slaProcessResultSchema.safeParse({ processedCount: -1, reminderCount: 0, escalationCount: 0 }).success).toBe(false);
        expect(slaProcessResultSchema.safeParse({ processedCount: 1, reminderCount: 1, escalationCount: 1.2 }).success).toBe(false);
        expect(slaProcessResultSchema.safeParse({ processedCount: 1, reminderCount: 1, escalationCount: 1, extra: 1 }).success).toBe(false);
    });
});
