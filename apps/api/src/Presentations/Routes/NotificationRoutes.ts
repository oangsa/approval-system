import { z } from "zod";
import { errorResponseSchema, markAllReadResultSchema, notificationSchema, notificationSearchSchema } from "@workflow/contracts";
import type { NotificationService } from "../../Applications/Notifications/NotificationService";
import type { IIdentityHttpDependencies } from "../composition";
import { requireAuthentication } from "../Guards/authentication";
import { HttpError } from "../errors";

async function validateEmptyBody(request: Request): Promise<void>
{
    const text = await request.text();
    if (!text.trim()) return;
    let body: unknown;
    try
    {
        body = JSON.parse(text);
    }
    catch
    {
        throw new HttpError("BAD_REQUEST");
    }
    if (!z.strictObject({}).safeParse(body).success) throw new HttpError("VALIDATION_ERROR");
}

export function createNotificationOpenApi()
{
    const response = (schema: z.ZodType) => ({ description: "Success", content: { "application/json": { schema: z.toJSONSchema(schema) } } });
    const error = { description: "Error", content: { "application/json": { schema: z.toJSONSchema(errorResponseSchema) } } };
    const id = [{ name: "id", in: "path", required: true, schema: { type: "string", format: "uuid" } }];
    return { openapi: "3.1.0", info: { title: "Notifications API", version: "1.0.0" }, paths: {
        "/api/v1/notifications/search": { post: { security: [{ bearerAuth: [] }], requestBody: { required: true, content: { "application/json": { schema: z.toJSONSchema(notificationSearchSchema, { io: "input" }) } } }, responses: { "200": { ...response(z.array(notificationSchema)), headers: { "X-Pagination": { schema: { type: "string" } } } }, default: error } } },
        "/api/v1/notifications/{id}/read": { patch: { security: [{ bearerAuth: [] }], parameters: id, responses: { "200": response(notificationSchema), default: error } } },
        "/api/v1/notifications/mark-all-read": { post: { security: [{ bearerAuth: [] }], responses: { "200": response(markAllReadResultSchema), default: error } } },
    }, components: { securitySchemes: { bearerAuth: { type: "http", scheme: "bearer" } } } };
}
export function registerNotificationRoutes(app: {
    route(method: "PATCH" | "POST", path: string, handler: (context: { request: Request; params: Record<string, string> }) => Promise<Response>, hook: { parse: "none" }): unknown;
}, identity: IIdentityHttpDependencies, service: NotificationService): void
{
    app.route("POST", "/api/v1/notifications/search", async ({ request }) =>
    {
        const actor = await requireAuthentication(request.headers.get("authorization"), identity.authenticate);
        let body: unknown;
        try
        {
            body = await request.json();
        }
        catch
        {
            throw new HttpError("BAD_REQUEST");
        }
        const query = notificationSearchSchema.safeParse(body);
        if (!query.success) throw new HttpError("VALIDATION_ERROR");
        const result = await service.Search(actor, query.data);
        return Response.json(z.array(notificationSchema).parse(result.items), { headers: { "X-Pagination": JSON.stringify(result.pagination) } });
    }, { parse: "none" });
    app.route("PATCH", "/api/v1/notifications/:id/read", async ({ request, params }) =>
    {
        const actor = await requireAuthentication(request.headers.get("authorization"), identity.authenticate);
        if (!z.uuid().safeParse(params.id).success) throw new HttpError("NOT_FOUND");
        await validateEmptyBody(request);
        return Response.json(notificationSchema.parse(await service.MarkRead(actor, params.id!)));
    }, { parse: "none" });
    app.route("POST", "/api/v1/notifications/mark-all-read", async ({ request }) =>
    {
        const actor = await requireAuthentication(request.headers.get("authorization"), identity.authenticate);
        await validateEmptyBody(request);
        return Response.json(markAllReadResultSchema.parse(await service.MarkAllRead(actor)));
    }, { parse: "none" });
}
