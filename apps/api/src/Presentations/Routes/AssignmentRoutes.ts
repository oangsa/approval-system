import { z } from "zod";
import { adminApprovalTaskSearchSchema, adminApprovalTaskSummarySchema, approvalTaskSchema, createDelegationSchema, delegationCandidateSchema, delegationCandidateSearchSchema, delegationSchema, delegationSearchSchema, errorResponseSchema, reassignTaskSchema, revokeDelegationSchema } from "@workflow/contracts";
import type { AssignmentService } from "../../Applications/Assignments/AssignmentService";
import type { IIdentityHttpDependencies } from "../composition";
import { requireAuthentication } from "../Guards/authentication";
import { HttpError } from "../errors";

const descriptors = [
    ["/api/v1/admin/approval-tasks/search", adminApprovalTaskSearchSchema, z.array(adminApprovalTaskSummarySchema), 200, true],
    ["/api/v1/approval-tasks/:id/reassign", reassignTaskSchema, approvalTaskSchema, 200, false],
    ["/api/v1/delegations/eligible-reviewers/search", delegationCandidateSearchSchema, z.array(delegationCandidateSchema), 200, true],
    ["/api/v1/delegations/search", delegationSearchSchema, z.array(delegationSchema), 200, true],
    ["/api/v1/delegations", createDelegationSchema, delegationSchema, 201, false],
    ["/api/v1/delegations/:id/revoke", revokeDelegationSchema, delegationSchema, 200, false],
] as const;
export function createAssignmentOpenApi()
{
    return { openapi: "3.1.0", info: { title: "Reviewer assignment API", version: "1.0.2" }, paths: Object.fromEntries(descriptors.map(([path, body, response, status, paged]) => [path.replace(":id", "{id}"), { post: {
        security: [{ bearerAuth: [] }], parameters: [
            ...(path.includes(":id") ? [{ name: "id", in: "path", required: true, schema: { type: "string", format: "uuid" } }] : []),
            ...((path.endsWith("/reassign") || path === "/api/v1/delegations") ? [{ name: "Idempotency-Key", in: "header", required: true, schema: { type: "string", format: "uuid" } }] : []),
        ], requestBody: { required: true, content: { "application/json": { schema: z.toJSONSchema(body, { io: "input" }) } } },
        responses: { [status]: { description: "Success", ...(paged ? { headers: { "X-Pagination": { schema: { type: "string" } } } } : {}), content: { "application/json": { schema: z.toJSONSchema(response, { io: "input" }) } } }, default: { description: "Error", content: { "application/json": { schema: z.toJSONSchema(errorResponseSchema) } } } },
    } }])) };
}
function parse<T>(schema: z.ZodType<T>, body: unknown): T
{
    const result = schema.safeParse(body);
    if (!result.success) throw new HttpError("VALIDATION_ERROR");
    return result.data;
}
export function registerAssignmentRoutes(app: { route(method: "POST", path: string, handler: (context: { request: Request; params: Record<string, string> }) => Promise<Response>, hook: { parse: "none" }): unknown }, identity: IIdentityHttpDependencies, service: AssignmentService): void
{
    for (const [path] of descriptors)
    {
        app.route("POST", path, async ({ request, params }) =>
        {
            const actor = await requireAuthentication(request.headers.get("authorization"), identity.authenticate);
            if (params?.id && !z.uuid().safeParse(params.id).success) throw new HttpError("NOT_FOUND");
            const id = params?.id?.toLowerCase() ?? "";
            if ((path.startsWith("/api/v1/admin/") || path.endsWith("/reassign")) && !actor.roles.includes("ADMINISTRATOR")) throw new HttpError("FORBIDDEN");
            let body: unknown;
            try
            {
                body = await request.json();
            }
            catch
            {
                throw new HttpError("BAD_REQUEST");
            }
            if (path === "/api/v1/admin/approval-tasks/search")
            {
                const result = await service.AdminSearch(actor, parse(adminApprovalTaskSearchSchema, body));
                return Response.json(z.array(adminApprovalTaskSummarySchema).parse(result.items), { headers: { "X-Pagination": JSON.stringify(result.pagination) } });
            }
            if (path.endsWith("/reassign"))
            {
                const key = parse(z.uuid(), request.headers.get("Idempotency-Key")).toLowerCase();
                return Response.json(approvalTaskSchema.parse(await service.Reassign(actor, id, parse(reassignTaskSchema, body), key)));
            }
            if (path.endsWith("/eligible-reviewers/search"))
            {
                const result = await service.Candidates(actor, parse(delegationCandidateSearchSchema, body));
                return Response.json(z.array(delegationCandidateSchema).parse(result.items), { headers: { "X-Pagination": JSON.stringify(result.pagination) } });
            }
            if (path.endsWith("/search"))
            {
                const result = await service.Search(actor, parse(delegationSearchSchema, body));
                return Response.json(z.array(delegationSchema).parse(result.items), { headers: { "X-Pagination": JSON.stringify(result.pagination) } });
            }
            if (path.endsWith("/revoke")) return Response.json(delegationSchema.parse(await service.Revoke(actor, id, parse(revokeDelegationSchema, body).expectedVersion)));
            return Response.json(delegationSchema.parse(await service.Create(actor, parse(createDelegationSchema, body), parse(z.uuid(), request.headers.get("Idempotency-Key")).toLowerCase())), { status: 201 });
        }, { parse: "none" });
    }
}
