import { randomUUID } from "node:crypto";
import { expect, test } from "vitest";
import { loginResponseSchema, type ReportAggregateRow } from "@workflow/contracts";
import { ReportingService } from "../../src/Applications/Reporting/ReportingService";
import type { IReportPdfRenderer, IReportingRepository } from "../../src/Domains/Reporting/Ports";
import { ReportPdfRenderer } from "../../src/Infrastructures/Reporting/ReportPdfRenderer";
import { createApplication } from "../../src/Presentations/createApplication";
import { createReportingOpenApi } from "../../src/Presentations/Routes/ReportingRoutes";
import { expectHttpError, identityHttpFixture } from "../helpers/identityHttp";
import { extractPdfText } from "../helpers/pdfText";

test("reporting authenticates, preserves server scope and exposes direct paginated rows", async () =>
{
    const fixture = identityHttpFixture();
    const scopes: unknown[] = [];
    const repository: IReportingRepository = {
        CurrentActor: async (actor) => actor,
        Dashboard: async (actor, _scope, now) => ({ roleContext: [...actor.roles], generatedAt: now.toISOString(), unreadNotifications: 0, summary: { ownRequests: 0, pendingRequests: 0, returnedRequests: 0, approvedRequests: 0, rejectedRequests: 0 }, recentRequests: [] }),
        Search: async (_actor, scope, query) =>
        {
            scopes.push(scope);
            return { items: [], pagination: { currentPage: query.pageNumber, pageSize: query.pageSize, totalPages: 0, totalCount: 0, hasPrevious: false, hasNext: false } };
        },
    };
    const app = createApplication(undefined, fixture.dependencies, undefined, undefined, undefined, undefined, undefined, new ReportingService({ Run: (operation) => operation(repository) }));
    const login = await app.handle(new Request("http://localhost/api/v1/auth/login", { method: "POST", headers: { "content-type": "application/json", origin: "http://localhost:3000" }, body: JSON.stringify({ email: fixture.account.email, password: "password" }) }));
    const { accessToken } = loginResponseSchema.parse(await login.json());
    const send = (body: string, token = accessToken) => app.handle(new Request("http://localhost/api/v1/reports/requests/search", { method: "POST", headers: { authorization: `Bearer ${token}`, "content-type": "application/json", origin: "http://localhost:3000" }, body }));
    const response = await send("{}");
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual([]);
    expect(JSON.parse(response.headers.get("x-pagination")!)).toMatchObject({ totalCount: 0, totalPages: 0 });
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(response.headers.get("access-control-expose-headers")?.toLowerCase()).toContain("x-pagination");
    expect(scopes).toEqual([{ requester: true, reviewer: false, administrator: false }]);
    expect((await send('{"role":"ADMINISTRATOR"}')).status).toBe(422);
    expect((await send("{")).status).toBe(400);
    expect((await send("{}", "invalid")).status).toBe(401);
    const dashboard = await app.handle(new Request("http://localhost/api/v1/dashboard", { headers: { authorization: `Bearer ${accessToken}` } }));
    expect(dashboard.status).toBe(200);
    expect(await dashboard.json()).toMatchObject({ roleContext: ["REQUESTER"], recentRequests: [] });
    const preflight = await app.handle(new Request("http://localhost/api/v1/reports/requests/search", { method: "OPTIONS", headers: { origin: "http://localhost:3000", "access-control-request-method": "POST", "access-control-request-headers": "authorization, content-type" } }));
    expect(preflight.status).toBe(204);
    const options = (path: string, origin: string, method: string) => app.handle(new Request(`http://localhost${path}`, { method: "OPTIONS", headers: { origin, "access-control-request-method": method } }));
    expect((await options("/api/v1/dashboard", "http://localhost:3000", "GET")).status).toBe(204);
    expect((await options("/api/v1/dashboard", "http://localhost:3000", "POST")).status).toBe(403);
    expect((await options("/api/v1/reports/requests/search", "http://evil.example", "POST")).status).toBe(403);
});

test("reporting OpenAPI describes direct responses, PDF export and pagination", () =>
{
    const document = createReportingOpenApi();
    expect(document.paths["/api/v1/reports/requests/search"].post).toMatchObject({ requestBody: { content: { "application/json": { schema: { additionalProperties: false } } } }, responses: { "200": { headers: { "X-Pagination": expect.anything() }, content: { "application/json": { schema: { type: "array" } } } } } });
    expect(document.paths["/api/v1/reports/requests/pdf"].post).toMatchObject({
        requestBody: { content: { "application/json": { schema: { additionalProperties: false } } } },
        responses: {
            "200": {
                headers: {
                    "Content-Disposition": expect.anything(),
                    "Cache-Control": expect.anything(),
                    "X-Content-Type-Options": expect.anything(),
                },
                content: {
                    "application/pdf": {
                        schema: { type: "string", format: "binary" },
                    },
                },
            },
        },
    });
    expect(document.paths["/api/v1/dashboard"].get.responses["200"]).toBeDefined();
});

test("EP-075 and API-10 export PDF binary stream, empty-state PDF, and CORS preflight", async () =>
{
    const fixture = identityHttpFixture();
    const rows: ReportAggregateRow[] = [
        { dimension: "DEPARTMENT", key: "11111111-1111-4111-8111-111111111111", label: "ฝ่ายจัดซื้อ (Procurement)", count: 5 },
        { dimension: "DEPARTMENT", key: "UNASSIGNED", label: "No department", count: 2 },
    ];
    const repository: IReportingRepository = {
        CurrentActor: async (actor) => actor,
        Dashboard: async (actor, _scope, now) => ({ roleContext: [...actor.roles], generatedAt: now.toISOString(), unreadNotifications: 0, summary: { ownRequests: 0, pendingRequests: 0, returnedRequests: 0, approvedRequests: 0, rejectedRequests: 0 }, recentRequests: [] }),
        Search: async (_actor, _scope, query) =>
        {
            if (query.searchTerm?.value === "NO_MATCH")
            {
                return {
                    items: [],
                    pagination: { currentPage: query.pageNumber, pageSize: query.pageSize, totalPages: 0, totalCount: 0, hasPrevious: false, hasNext: false },
                };
            }
            return {
                items: rows,
                pagination: { currentPage: query.pageNumber, pageSize: query.pageSize, totalPages: 1, totalCount: rows.length, hasPrevious: false, hasNext: false },
            };
        },
    };
    const service = new ReportingService(
        { Run: (operation) => operation(repository) },
        () => new Date("2026-11-30T10:00:00.000Z"),
        new ReportPdfRenderer(),
    );
    const app = createApplication(undefined, fixture.dependencies, undefined, undefined, undefined, undefined, undefined, service);
    const login = await app.handle(new Request("http://localhost/api/v1/auth/login", {
        method: "POST",
        headers: { "content-type": "application/json", origin: "http://localhost:3000" },
        body: JSON.stringify({ email: fixture.account.email, password: "password" }),
    }));
    const { accessToken } = loginResponseSchema.parse(await login.json());

    const requestId = randomUUID();
    const response = await app.handle(new Request("http://localhost/api/v1/reports/requests/pdf", {
        method: "POST",
        headers: {
            authorization: `Bearer ${accessToken}`,
            "content-type": "application/json",
            origin: "http://localhost:3000",
            "x-request-id": requestId,
        },
        body: JSON.stringify({ dimension: "DEPARTMENT" }),
    }));

    expect(response.status).toBe(200);
    expect(response.headers.get("content-type")).toBe("application/pdf");
    expect(response.headers.get("content-disposition")).toBe('attachment; filename="requests-report-department-page-1.pdf"');
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(response.headers.get("x-content-type-options")).toBe("nosniff");
    expect(response.headers.get("x-request-id")).toBe(requestId);
    expect(response.headers.get("access-control-expose-headers")?.toLowerCase()).toContain("content-disposition");

    for (const [body, filename] of [
        [{}, "requests-report-status-page-1.pdf"],
        [{ dimension: "TYPE", pageNumber: 2 }, "requests-report-type-page-2.pdf"],
        [{ dimension: "DEPARTMENT", pageNumber: 3 }, "requests-report-department-page-3.pdf"],
        [{ dimension: "OUTCOME", pageNumber: 1 }, "requests-report-outcome-page-1.pdf"],
    ] as const)
    {
        const result = await app.handle(new Request("http://localhost/api/v1/reports/requests/pdf", {
            method: "POST", headers: { authorization: `Bearer ${accessToken}`, "content-type": "application/json" }, body: JSON.stringify(body),
        }));
        expect(result.status).toBe(200);
        expect(result.headers.get("content-disposition")).toBe(`attachment; filename="${filename}"`);
    }
    for (const body of [{ dimension: "INVALID" }, { pageNumber: 0 }])
    {
        const result = await app.handle(new Request("http://localhost/api/v1/reports/requests/pdf", {
            method: "POST", headers: { authorization: `Bearer ${accessToken}`, "content-type": "application/json" }, body: JSON.stringify(body),
        }));
        expect(result.status).toBe(422);
        expect(result.headers.get("content-type")).not.toContain("application/pdf");
    }

    const bytes = new Uint8Array(await response.arrayBuffer());
    expect(Number(response.headers.get("content-length"))).toBe(bytes.byteLength);
    expect(new TextDecoder().decode(bytes.slice(0, 5))).toBe("%PDF-");
    expect(new TextDecoder().decode(bytes.slice(-16)).trimEnd().endsWith("%%EOF")).toBe(true);

    const parsed = await extractPdfText(bytes);
    expect(parsed.fullText).toContain("ฝ่ายจัดซื้อ (Procurement)");
    expect(parsed.fullText).toContain("No department");
    expect(parsed.fullText).toContain("Groups on page: 2");
    expect(parsed.fullText).toContain("Total on page: 7");
    expect(parsed.fullText).not.toContain(fixture.account.email);
    expect(parsed.fullText).not.toContain(accessToken);

    const emptyResponse = await app.handle(new Request("http://localhost/api/v1/reports/requests/pdf", {
        method: "POST",
        headers: {
            authorization: `Bearer ${accessToken}`,
            "content-type": "application/json",
            origin: "http://localhost:3000",
        },
        body: JSON.stringify({ dimension: "DEPARTMENT", searchTerm: { name: "label", value: "NO_MATCH" } }),
    }));
    expect(emptyResponse.status).toBe(200);
    expect(emptyResponse.headers.get("content-type")).toBe("application/pdf");
    const emptyBytes = new Uint8Array(await emptyResponse.arrayBuffer());
    expect(new TextDecoder().decode(emptyBytes.slice(0, 5))).toBe("%PDF-");
    const emptyParsed = await extractPdfText(emptyBytes);
    expect(emptyParsed.fullText).toContain("No groups match the current scope and filters.");
    expect(emptyParsed.fullText).toContain("Total on page: 0");

    const allowedPreflight = await app.handle(new Request("http://localhost/api/v1/reports/requests/pdf", {
        method: "OPTIONS",
        headers: {
            origin: "http://localhost:3000",
            "access-control-request-method": "POST",
            "access-control-request-headers": "authorization, content-type, x-request-id",
        },
    }));
    expect(allowedPreflight.status).toBe(204);
    expect(allowedPreflight.headers.get("access-control-expose-headers")?.toLowerCase()).toContain("content-disposition");

    const badOriginPreflight = await app.handle(new Request("http://localhost/api/v1/reports/requests/pdf", {
        method: "OPTIONS",
        headers: {
            origin: "http://evil.example",
            "access-control-request-method": "POST",
        },
    }));
    expect(badOriginPreflight.status).toBe(403);

    const badMethodPreflight = await app.handle(new Request("http://localhost/api/v1/reports/requests/pdf", {
        method: "OPTIONS",
        headers: {
            origin: "http://localhost:3000",
            "access-control-request-method": "GET",
        },
    }));
    expect(badMethodPreflight.status).toBe(403);
});

test("API-07 returns sanitized JSON error envelopes for invalid requests, auth failures, and renderer errors", async () =>
{
    const fixture = identityHttpFixture();
    const repository: IReportingRepository = {
        CurrentActor: async (actor) => actor,
        Dashboard: async (actor, _scope, now) => ({ roleContext: [...actor.roles], generatedAt: now.toISOString(), unreadNotifications: 0, summary: { ownRequests: 0, pendingRequests: 0, returnedRequests: 0, approvedRequests: 0, rejectedRequests: 0 }, recentRequests: [] }),
        Search: async (_actor, _scope, query) => ({
            items: [{ dimension: "STATUS", key: "PENDING", label: "PENDING", count: 1 }],
            pagination: { currentPage: query.pageNumber, pageSize: query.pageSize, totalPages: 1, totalCount: 1, hasPrevious: false, hasNext: false },
        }),
    };
    const failingRenderer: IReportPdfRenderer = {
        Render: async () =>
        {
            throw new Error("Injected sentinel SQL stack trace /var/private/key.pem");
        },
    };
    const app = createApplication(
        undefined,
        fixture.dependencies,
        undefined,
        undefined,
        undefined,
        undefined,
        undefined,
        new ReportingService({ Run: (operation) => operation(repository) }, () => new Date(), failingRenderer),
    );

    const login = await app.handle(new Request("http://localhost/api/v1/auth/login", {
        method: "POST",
        headers: { "content-type": "application/json", origin: "http://localhost:3000" },
        body: JSON.stringify({ email: fixture.account.email, password: "password" }),
    }));
    const { accessToken } = loginResponseSchema.parse(await login.json());

    const sendPdf = (body: string, headers: Record<string, string> = { authorization: `Bearer ${accessToken}` }) =>
        app.handle(new Request("http://localhost/api/v1/reports/requests/pdf", {
            method: "POST",
            headers: { "content-type": "application/json", origin: "http://localhost:3000", ...headers },
            body,
        }));

    const badJsonId = randomUUID();
    const badJson = await sendPdf("{", { authorization: `Bearer ${accessToken}`, "x-request-id": badJsonId });
    const badJsonBody = await expectHttpError(badJson, 400);
    expect(badJsonBody.requestId).toBe(badJsonId);

    for (const payload of [
        '{"role":"ADMINISTRATOR"}',
        '{"sql":"SELECT 1"}',
        '{"pageSize":101}',
    ])
    {
        const invalidRes = await sendPdf(payload);
        await expectHttpError(invalidRes, 422);
    }

    const noAuth = await sendPdf("{}", {});
    await expectHttpError(noAuth, 401);

    const badAuth = await sendPdf("{}", { authorization: "Bearer invalid" });
    await expectHttpError(badAuth, 401);

    const renderFailureId = randomUUID();
    const renderFailure = await sendPdf("{}", { authorization: `Bearer ${accessToken}`, "x-request-id": renderFailureId });
    const failureBody = await expectHttpError(renderFailure, 500);
    expect(failureBody.requestId).toBe(renderFailureId);
    expect(renderFailure.headers.get("content-type")).toContain("application/json");
    const rawFailureText = await renderFailure.text();
    expect(rawFailureText.startsWith("%PDF-")).toBe(false);
    expect(rawFailureText).not.toContain("/var/private/key.pem");
});
