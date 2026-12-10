import { z } from "zod";
import { dashboardSchema, errorResponseSchema, reportAggregateRowSchema, reportLabelLocaleSchema, reportSearchSchema } from "@workflow/contracts";
import type { ReportingService } from "../../Applications/Reporting/ReportingService";
import type { IIdentityHttpDependencies } from "../composition";
import { requireAuthentication } from "../Guards/authentication";
import { HttpError } from "../errors";

export function createReportingOpenApi()
{
    const response = (schema: z.ZodType) => ({ description: "Success", content: { "application/json": { schema: z.toJSONSchema(schema) } } });
    const error = { description: "Error", content: { "application/json": { schema: z.toJSONSchema(errorResponseSchema) } } };
    const reportRequestBody = {
        required: true,
        content: {
            "application/json": {
                schema: z.toJSONSchema(reportSearchSchema, { io: "input" }),
            },
        },
    };
    const reportLabelLanguage = [{
        name: "Accept-Language",
        in: "header",
        required: false,
        description: "Use en or th to sort by displayed labels before pagination.",
        schema: z.toJSONSchema(reportLabelLocaleSchema),
    }];
    return {
        openapi: "3.1.0",
        info: { title: "Reporting API", version: "1.0.0" },
        paths: {
            "/api/v1/dashboard": { get: { security: [{ bearerAuth: [] }], responses: { "200": response(dashboardSchema), default: error } } },
            "/api/v1/reports/requests/search": {
                post: {
                    security: [{ bearerAuth: [] }],
                    parameters: reportLabelLanguage,
                    requestBody: reportRequestBody,
                    responses: {
                        "200": { ...response(z.array(reportAggregateRowSchema)), headers: { "X-Pagination": { schema: { type: "string" } } } },
                        default: error,
                    },
                },
            },
            "/api/v1/reports/requests/pdf": {
                post: {
                    security: [{ bearerAuth: [] }],
                    parameters: reportLabelLanguage,
                    requestBody: reportRequestBody,
                    responses: {
                        "200": {
                            description: "PDF report export",
                            headers: {
                                "Content-Disposition": { schema: { type: "string" } },
                                "Cache-Control": { schema: { type: "string" } },
                                "X-Content-Type-Options": { schema: { type: "string" } },
                                "Content-Length": { schema: { type: "string" } },
                            },
                            content: {
                                "application/pdf": {
                                    schema: { type: "string", format: "binary" },
                                },
                            },
                        },
                        default: error,
                    },
                },
            },
        },
        components: { securitySchemes: { bearerAuth: { type: "http", scheme: "bearer" } } },
    };
}

async function parseReportSearchBody(request: Request)
{
    let body: unknown;
    try
    {
        body = await request.json();
    }
    catch
    {
        throw new HttpError("BAD_REQUEST");
    }
    const query = reportSearchSchema.safeParse(body);
    if (!query.success)
    {
        throw new HttpError("VALIDATION_ERROR");
    }
    const labelLocale = reportLabelLocaleSchema.safeParse(request.headers.get("accept-language")).data;
    return { query: query.data, labelLocale };
}

export function registerReportingRoutes(app: {
    route(method: "GET" | "POST", path: string, handler: (context: { request: Request }) => Promise<Response>, hook: { parse: "none" }): unknown;
}, identity: IIdentityHttpDependencies, service: ReportingService): void
{
    app.route("GET", "/api/v1/dashboard", async ({ request }) =>
    {
        const actor = await requireAuthentication(request.headers.get("authorization"), identity.authenticate);
        return Response.json(dashboardSchema.parse(await service.Dashboard(actor)));
    }, { parse: "none" });
    app.route("POST", "/api/v1/reports/requests/search", async ({ request }) =>
    {
        const actor = await requireAuthentication(request.headers.get("authorization"), identity.authenticate);
        const { query, labelLocale } = await parseReportSearchBody(request);
        const result = await service.Search(actor, query, labelLocale);
        return Response.json(z.array(reportAggregateRowSchema).parse(result.items), { headers: { "X-Pagination": JSON.stringify(result.pagination) } });
    }, { parse: "none" });
    app.route("POST", "/api/v1/reports/requests/pdf", async ({ request }) =>
    {
        const actor = await requireAuthentication(request.headers.get("authorization"), identity.authenticate);
        const { query, labelLocale } = await parseReportSearchBody(request);
        const pdfBytes = await service.ExportPdf(actor, query, labelLocale);
        const payload = new Uint8Array(pdfBytes.byteLength);
        payload.set(pdfBytes);
        return new Response(payload, {
            status: 200,
            headers: {
                "Cache-Control": "no-store",
                "X-Content-Type-Options": "nosniff",
                "Content-Type": "application/pdf",
                "Content-Disposition": `attachment; filename="requests-report-${query.dimension.toLowerCase()}-page-${query.pageNumber}.pdf"`,
                "Content-Length": String(payload.byteLength),
            },
        });
    }, { parse: "none" });
}
