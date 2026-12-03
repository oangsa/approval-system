import { z } from "zod";
import { errorResponseSchema } from "@workflow/contracts";
import { adminAccountDescriptors } from "./AdminAccountRoutes";
import { accountAuthDescriptors } from "./AccountRoutes";
export function createAccountOpenApi()
{
    const paths: Record<string, Record<string, unknown>> = {};
    for (const [method, path, request, response, status] of [...accountAuthDescriptors, ...adminAccountDescriptors])
    {
        const target = path.replace(":id", "{id}");
        const resource = /^\/api\/v1\/(?:users|departments)(?:\/:id)?$/.test(path) && !path.endsWith("/search") || path.endsWith("/roles") || path.endsWith("/department");
        const parameters = [
            ...(path.includes(":id") ? [{ name: "id", in: "path", required: true, schema: { type: "string", format: "uuid" } }] : []),
            ...(path.endsWith("/recovery-grants") ? [{ name: "Idempotency-Key", in: "header", required: true, schema: { type: "string", format: "uuid" } }] : []),
        ];
        paths[target] ??= {};
        paths[target][method.toLowerCase()] = {
            security: !path.startsWith("/api/v1/auth/") || path.endsWith("/change") || path.endsWith("/regenerate") ? [{ bearerAuth: [] }] : [],
            ...(parameters.length ? { parameters } : {}),
            ...(request ? { requestBody: { required: true, content: { "application/json": { schema: z.toJSONSchema(request, { io: "input" }) } } } } : {}),
            responses: {
                [status]: { description: "Success; one-time secrets are never replayed", ...(resource ? { headers: { ETag: { description: "Quoted numeric resource version for expectedVersion", schema: { type: "string", pattern: '^"[0-9]+"$' } }, ...(method === "POST" && (path === "/api/v1/users" || path === "/api/v1/departments") ? { Location: { description: "Created resource URI", schema: { type: "string", format: "uri-reference" } } } : {}) } } : {}), content: { "application/json": { schema: z.toJSONSchema(response, { io: "input" }) } } },
                default: { description: "Safe error", content: { "application/json": { schema: z.toJSONSchema(errorResponseSchema) } } },
            },
        };
    }
    return { openapi: "3.1.0", info: { title: "Account management and recovery", version: "1.0.0" }, paths, components: { securitySchemes: { bearerAuth: { type: "http", scheme: "bearer" } } } };
}
