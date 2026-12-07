import { describe, expect, test } from "vitest";
import { loginResponseSchema, markAllReadResultSchema, notificationSchema, paginationSchema, type Notification, type NotificationKind, type NotificationSearch } from "@workflow/contracts";
import { NotificationService } from "../../src/Applications/Notifications/NotificationService";
import type { INotificationRepository, INotificationUnitOfWork } from "../../src/Domains/Notifications/Ports";
import { createApplication } from "../../src/Presentations/createApplication";
import { createNotificationOpenApi } from "../../src/Presentations/Routes/NotificationRoutes";
import { expectHttpError, identityHttpFixture } from "../helpers/identityHttp";

interface IStoredNotification
{
    id: string;
    recipientId: string;
    logicalEventKey: string;
    kind: NotificationKind;
    title: string;
    message: string;
    requestId: string | null;
    taskId: string | null;
    createdAt: Date;
    readAt: Date | null;
}

function createNotificationsFixture()
{
    const identity = identityHttpFixture();
    let now = new Date("2026-11-10T09:00:00.000Z");

    const rows: IStoredNotification[] = [
        {
            id: "10000000-0000-4000-8000-000000000003",
            recipientId: identity.account.id,
            logicalEventKey: "task-assigned:1",
            kind: "TASK_ASSIGNED",
            title: "Task assigned (REQ-00000001)",
            message: "Request REQ-00000001 requires your Stage 1 approval review.",
            requestId: "20000000-0000-4000-8000-000000000001",
            taskId: "30000000-0000-4000-8000-000000000001",
            createdAt: new Date("2026-11-10T08:00:00.000Z"),
            readAt: null,
        },
        {
            id: "10000000-0000-4000-8000-000000000001",
            recipientId: identity.account.id,
            logicalEventKey: "request-terminal:1:APPROVED",
            kind: "REQUEST_APPROVED",
            title: "Request approved (REQ-00000002)",
            message: "Your request REQ-00000002 has been approved.",
            requestId: "20000000-0000-4000-8000-000000000002",
            taskId: null,
            createdAt: new Date("2026-11-10T08:30:00.000Z"),
            readAt: null,
        },
        {
            id: "10000000-0000-4000-8000-000000000002",
            recipientId: identity.account.id,
            logicalEventKey: "request-terminal:2:RETURNED",
            kind: "REQUEST_RETURNED",
            title: "Request returned (REQ-00000003)",
            message: "Your request REQ-00000003 was returned for revision.",
            requestId: "20000000-0000-4000-8000-000000000003",
            taskId: null,
            createdAt: new Date("2026-11-10T08:30:00.000Z"),
            readAt: new Date("2026-11-10T08:45:00.000Z"),
        },
        {
            id: "10000000-0000-4000-8000-000000000099",
            recipientId: identity.other.id,
            logicalEventKey: "task-assigned:other",
            kind: "TASK_ASSIGNED",
            title: "Other user notification",
            message: "Private notification for another recipient.",
            requestId: "20000000-0000-4000-8000-000000000099",
            taskId: "30000000-0000-4000-8000-000000000099",
            createdAt: new Date("2026-11-10T08:50:00.000Z"),
            readAt: null,
        },
    ];

    const project = (row: IStoredNotification): Notification => notificationSchema.parse({
        id: row.id,
        kind: row.kind,
        title: row.title,
        message: row.message,
        ...(row.requestId ? { requestId: row.requestId } : {}),
        ...(row.taskId ? { taskId: row.taskId } : {}),
        createdAt: row.createdAt.toISOString(),
        readAt: row.readAt?.toISOString() ?? null,
    });

    const repository: INotificationRepository = {
        CurrentActor: async (actor) => actor,
        Search: async (recipientId, query: NotificationSearch) =>
        {
            const filtered = rows
                .filter((row) => row.recipientId === recipientId)
                .filter((row) => query.search.every((filter) =>
                {
                    if (filter.name === "readAt")
                    {
                        return filter.condition === "ISNULL" ? row.readAt === null : row.readAt !== null;
                    }
                    if (filter.name === "kind")
                    {
                        return row.kind === filter.value;
                    }
                    const created = row.createdAt.getTime();
                    const bound = new Date(filter.value).getTime();
                    switch (filter.condition)
                    {
                        case "GREATER": return created > bound;
                        case "LESSER": return created < bound;
                        case "GREATEROREQUAL": return created >= bound;
                        case "LESSEROREQUAL": return created <= bound;
                    }
                }))
                .sort((a, b) =>
                {
                    const delta = query.orderBy === "createdAt asc"
                        ? a.createdAt.getTime() - b.createdAt.getTime()
                        : b.createdAt.getTime() - a.createdAt.getTime();
                    return delta !== 0 ? delta : a.id.localeCompare(b.id);
                });

            const totalCount = filtered.length;
            const totalPages = Math.ceil(totalCount / query.pageSize);
            const offset = (query.pageNumber - 1) * query.pageSize;
            return {
                items: filtered.slice(offset, offset + query.pageSize).map(project),
                pagination: {
                    currentPage: query.pageNumber,
                    pageSize: query.pageSize,
                    totalPages,
                    totalCount,
                    hasPrevious: query.pageNumber > 1,
                    hasNext: query.pageNumber < totalPages,
                },
            };
        },
        MarkRead: async (recipientId, notificationId, at) =>
        {
            const row = rows.find((item) => item.id === notificationId && item.recipientId === recipientId);
            if (!row)
            {
                return null;
            }
            if (row.readAt === null)
            {
                row.readAt = at;
            }
            return project(row);
        },
        MarkAllRead: async (recipientId, at) =>
        {
            let updatedCount = 0;
            for (const row of rows)
            {
                if (row.recipientId === recipientId && row.readAt === null)
                {
                    row.readAt = at;
                    updatedCount++;
                }
            }
            return { updatedCount };
        },
    };

    const unitOfWork: INotificationUnitOfWork = {
        Run: (operation) => operation(repository),
    };

    const service = new NotificationService(unitOfWork, () => new Date(now));
    const app = createApplication(
        undefined,
        identity.dependencies,
        undefined,
        undefined,
        undefined,
        undefined,
        undefined,
        undefined,
        undefined,
        { notifications: service },
    );

    const advanceTime = (ms: number) =>
    {
        now = new Date(now.getTime() + ms);
    };

    return { identity, app, rows, advanceTime };
}

async function login(app: ReturnType<typeof createApplication>, email: string): Promise<string>
{
    const response = await app.handle(new Request("http://localhost/api/v1/auth/login", {
        method: "POST",
        headers: { "content-type": "application/json", origin: "http://localhost:3000" },
        body: JSON.stringify({ email, password: "password" }),
    }));
    expect(response.status).toBe(200);
    return loginResponseSchema.parse(await response.json()).accessToken;
}

describe("notifications HTTP integration", () =>
{
    test("EP-070 searches own inbox with X-Pagination, Cache-Control: no-store, filters, and deterministic orderBy", async () =>
    {
        const { identity, app } = createNotificationsFixture();
        const userToken = await login(app, identity.account.email);

        const defaultRes = await app.handle(new Request("http://localhost/api/v1/notifications/search", {
            method: "POST",
            headers: {
                authorization: `Bearer ${userToken}`,
                "content-type": "application/json",
                origin: "http://localhost:3000",
            },
            body: JSON.stringify({}),
        }));
        expect(defaultRes.status).toBe(200);
        expect(defaultRes.headers.get("cache-control")).toBe("no-store");
        expect(defaultRes.headers.get("access-control-expose-headers")?.toLowerCase()).toContain("x-pagination");
        expect(paginationSchema.parse(JSON.parse(defaultRes.headers.get("x-pagination")!))).toEqual({
            currentPage: 1,
            pageSize: 20,
            totalPages: 1,
            totalCount: 3,
            hasPrevious: false,
            hasNext: false,
        });

        const defaultItems = (await defaultRes.json()) as Notification[];
        expect(defaultItems.map((item) => item.id)).toEqual([
            "10000000-0000-4000-8000-000000000001",
            "10000000-0000-4000-8000-000000000002",
            "10000000-0000-4000-8000-000000000003",
        ]);
        for (const item of defaultItems)
        {
            expect(notificationSchema.safeParse(item).success).toBe(true);
            expect(item).not.toHaveProperty("recipientId");
            expect(item).not.toHaveProperty("logicalEventKey");
        }

        const unreadAscRes = await app.handle(new Request("http://localhost/api/v1/notifications/search", {
            method: "POST",
            headers: {
                authorization: `Bearer ${userToken}`,
                "content-type": "application/json",
            },
            body: JSON.stringify({
                orderBy: "createdAt asc",
                search: [
                    { name: "readAt", condition: "ISNULL" },
                    { name: "createdAt", condition: "GREATEROREQUAL", value: "2026-11-10T08:00:00.000Z" },
                    { name: "kind", condition: "EQUAL", value: "TASK_ASSIGNED" },
                ],
            }),
        }));
        expect(unreadAscRes.status).toBe(200);
        const unreadAscItems = (await unreadAscRes.json()) as Notification[];
        expect(unreadAscItems.map((item) => item.id)).toEqual(["10000000-0000-4000-8000-000000000003"]);
    });

    test("EP-071 marks own notification read idempotently and returns indistinguishable 404 for foreign/missing/malformed IDs (SEC-10)", async () =>
    {
        const { identity, app, advanceTime } = createNotificationsFixture();
        const userToken = await login(app, identity.account.email);
        const targetId = "10000000-0000-4000-8000-000000000003";
        const foreignId = "10000000-0000-4000-8000-000000000099";
        const missingId = "10000000-0000-4000-8000-000000000404";

        const firstRead = await app.handle(new Request(`http://localhost/api/v1/notifications/${targetId}/read`, {
            method: "PATCH",
            headers: { authorization: `Bearer ${userToken}` },
        }));
        expect(firstRead.status).toBe(200);
        expect(firstRead.headers.get("cache-control")).toBe("no-store");
        const firstPayload = notificationSchema.parse(await firstRead.json());
        expect(firstPayload.readAt).toBe("2026-11-10T09:00:00.000Z");

        advanceTime(60_000);
        const secondRead = await app.handle(new Request(`http://localhost/api/v1/notifications/${targetId}/read`, {
            method: "PATCH",
            headers: { authorization: `Bearer ${userToken}` },
        }));
        expect(secondRead.status).toBe(200);
        const secondPayload = notificationSchema.parse(await secondRead.json());
        expect(secondPayload.readAt).toBe(firstPayload.readAt);

        const foreignErr = await expectHttpError(await app.handle(new Request(`http://localhost/api/v1/notifications/${foreignId}/read`, {
            method: "PATCH",
            headers: { authorization: `Bearer ${userToken}` },
        })), 404);
        const missingErr = await expectHttpError(await app.handle(new Request(`http://localhost/api/v1/notifications/${missingId}/read`, {
            method: "PATCH",
            headers: { authorization: `Bearer ${userToken}` },
        })), 404);
        const malformedErr = await expectHttpError(await app.handle(new Request("http://localhost/api/v1/notifications/not-a-uuid/read", {
            method: "PATCH",
            headers: { authorization: `Bearer ${userToken}` },
        })), 404);

        expect(foreignErr.message).toBe(missingErr.message);
        expect(malformedErr.message).toBe(missingErr.message);
    });

    test("EP-072 marks all own unread notifications read without affecting other users and repeats with 0", async () =>
    {
        const { identity, app, rows } = createNotificationsFixture();
        const userToken = await login(app, identity.account.email);

        const first = await app.handle(new Request("http://localhost/api/v1/notifications/mark-all-read", {
            method: "POST",
            headers: { authorization: `Bearer ${userToken}` },
        }));
        expect(first.status).toBe(200);
        expect(first.headers.get("cache-control")).toBe("no-store");
        expect(markAllReadResultSchema.parse(await first.json())).toEqual({ updatedCount: 2 });

        // Other user's unread notification stays unread.
        expect(rows.find((row) => row.recipientId === identity.other.id)?.readAt).toBeNull();

        const repeat = await app.handle(new Request("http://localhost/api/v1/notifications/mark-all-read", {
            method: "POST",
            headers: { authorization: `Bearer ${userToken}` },
        }));
        expect(repeat.status).toBe(200);
        expect(markAllReadResultSchema.parse(await repeat.json())).toEqual({ updatedCount: 0 });
    });

    test("API-04 rejects invalid search payloads (422), malformed JSON (400), and unauthenticated requests (401)", async () =>
    {
        const { identity, app } = createNotificationsFixture();
        const userToken = await login(app, identity.account.email);

        await expectHttpError(await app.handle(new Request("http://localhost/api/v1/notifications/search", {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: "{}",
        })), 401);

        await expectHttpError(await app.handle(new Request("http://localhost/api/v1/notifications/search", {
            method: "POST",
            headers: { authorization: `Bearer ${userToken}`, "content-type": "application/json" },
            body: "{",
        })), 400);

        for (const invalidBody of [
            { search: [{ name: "recipientId", condition: "EQUAL", value: identity.other.id }] },
            { search: [{ name: "readAt", condition: "EQUAL", value: "2026-11-10T09:00:00.000Z" }] },
            { search: [{ name: "kind", condition: "NOTEQUAL", value: "TASK_ASSIGNED" }] },
            { searchTerm: { name: "title", value: "REQ" } },
            { pageSize: 101 },
            { orderBy: "readAt desc" },
        ])
        {
            await expectHttpError(await app.handle(new Request("http://localhost/api/v1/notifications/search", {
                method: "POST",
                headers: { authorization: `Bearer ${userToken}`, "content-type": "application/json" },
                body: JSON.stringify(invalidBody),
            })), 422);
        }
    });

    test("API-04 mock repository covers empty, singleton and tied multi-page results", async () =>
    {
        const { identity, app, rows } = createNotificationsFixture();
        const token = await login(app, identity.account.email);
        const template = rows[0]!;
        rows.splice(0, rows.length);
        const search = async (body: object) => app.handle(new Request("http://localhost/api/v1/notifications/search", { method: "POST", headers: { authorization: `Bearer ${token}`, "content-type": "application/json" }, body: JSON.stringify(body) }));
        const empty = await search({});
        expect(await empty.json()).toEqual([]);
        expect(paginationSchema.parse(JSON.parse(empty.headers.get("x-pagination")!)).totalCount).toBe(0);
        for (let i = 0; i < 25; i++)
        {
            rows.push({ ...template, id: `10000000-0000-4000-8000-${String(i).padStart(12, "0")}`, logicalEventKey: `fixture:${i}` });
            if (i === 0)
            {
                const singleton = await search({});
                expect(await singleton.json()).toHaveLength(1);
                expect(paginationSchema.parse(JSON.parse(singleton.headers.get("x-pagination")!)).totalCount).toBe(1);
            }
        }
        const page = await search({ pageNumber: 2, pageSize: 20 });
        const items = (await page.json()) as Notification[];
        expect(items.map((item) => item.id)).toEqual(rows.slice(20).map((row) => row.id));
        expect(paginationSchema.parse(JSON.parse(page.headers.get("x-pagination")!))).toMatchObject({ totalCount: 25, totalPages: 2, hasNext: false, hasPrevious: true });
        const outOfRange = await search({ pageNumber: 3, pageSize: 20 });
        expect(await outOfRange.json()).toEqual([]);
        expect(paginationSchema.parse(JSON.parse(outOfRange.headers.get("x-pagination")!)).totalCount).toBe(25);
        for (const body of [{ pageNumber: 0 }, { pageSize: 0 }, { pageSize: 101 }]) await expectHttpError(await search(body), 422);
    });

    test("mutation routes reject invalid bodies without changing notifications", async () =>
    {
        for (const [path, method] of [["/api/v1/notifications/10000000-0000-4000-8000-000000000003/read", "PATCH"], ["/api/v1/notifications/mark-all-read", "POST"]] as const)
        {
            const { identity, app, rows } = createNotificationsFixture();
            const token = await login(app, identity.account.email);
            for (const [body, status] of [["{", 400], ['{"unexpected":true}', 422], ["[]", 422], ["null", 422]] as const)
            {
                const response = await app.handle(new Request(`http://localhost${path}`, { method, headers: { authorization: `Bearer ${token}`, "content-type": "application/json" }, body }));
                await expectHttpError(response, status);
                expect(rows.filter((row) => row.recipientId === identity.account.id && row.readAt === null)).toHaveLength(2);
            }
            for (const body of ["", "  ", "{}"])
            {
                const response = await app.handle(new Request(`http://localhost${path}`, { method, headers: { authorization: `Bearer ${token}` }, body }));
                expect(response.status).toBe(200);
            }
        }
    });

    test("generates OpenAPI specification and enforces CORS OPTIONS preflight for POST & PATCH", async () =>
    {
        const openApi = createNotificationOpenApi();
        expect(openApi.openapi).toBe("3.1.0");
        expect(openApi.paths["/api/v1/notifications/search"].post).toMatchObject({
            security: [{ bearerAuth: [] }],
            requestBody: { content: { "application/json": { schema: { additionalProperties: false } } } },
            responses: {
                "200": {
                    headers: { "X-Pagination": { schema: { type: "string" } } },
                    content: { "application/json": { schema: { type: "array" } } },
                },
            },
        });
        expect(openApi.paths["/api/v1/notifications/{id}/read"].patch.responses["200"]).toBeDefined();
        expect(openApi.paths["/api/v1/notifications/mark-all-read"].post.responses["200"]).toBeDefined();

        const { app } = createNotificationsFixture();
        const preflight = (path: string, method: string, origin = "http://localhost:3000") => app.handle(new Request(`http://localhost${path}`, {
            method: "OPTIONS",
            headers: {
                origin,
                "access-control-request-method": method,
                "access-control-request-headers": "authorization, content-type",
            },
        }));

        const searchOptions = await preflight("/api/v1/notifications/search", "POST");
        expect(searchOptions.status).toBe(204);
        expect(searchOptions.headers.get("access-control-allow-methods")).toBe("POST");
        expect(searchOptions.headers.get("access-control-expose-headers")?.toLowerCase()).toContain("x-pagination");

        const markAllOptions = await preflight("/api/v1/notifications/mark-all-read", "POST");
        expect(markAllOptions.status).toBe(204);
        expect(markAllOptions.headers.get("access-control-allow-methods")).toBe("POST");

        const markReadOptions = await preflight("/api/v1/notifications/10000000-0000-4000-8000-000000000003/read", "PATCH");
        expect(markReadOptions.status).toBe(204);
        expect(markReadOptions.headers.get("access-control-allow-methods")).toBe("PATCH");

        expect((await preflight("/api/v1/notifications/search", "PATCH")).status).toBe(403);
        expect((await preflight("/api/v1/notifications/10000000-0000-4000-8000-000000000003/read", "POST")).status).toBe(403);
        expect((await preflight("/api/v1/notifications/search", "POST", "http://evil.example")).status).toBe(403);
    });
});
