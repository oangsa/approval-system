import { z } from "zod";
import { accountSearchSchema, adminRecoveryGrantSchema, createDepartmentSchema, createUserSchema, departmentSummarySchema, issueAdminGrantSchema, patchDepartmentSchema, patchUserSchema, replaceDepartmentSchema, replaceRolesSchema, userSummarySchema } from "@workflow/contracts";
import type { AccountService } from "../../Applications/Accounts/AccountService";
import type { IIdentityHttpDependencies } from "../composition";
import { requireAuthentication } from "../Guards/authentication";
import { HttpError } from "../errors";
import { accountBody, parseAccountBody, type IAccountRouter } from "./AccountRoutes";
export const adminAccountDescriptors = [
    ["POST", "/api/v1/users", createUserSchema, userSummarySchema, 201],
    ["POST", "/api/v1/users/search", accountSearchSchema, z.array(userSummarySchema), 200],
    ["GET", "/api/v1/users/:id", null, userSummarySchema, 200],
    ["PATCH", "/api/v1/users/:id", patchUserSchema, userSummarySchema, 200],
    ["PUT", "/api/v1/users/:id/roles", replaceRolesSchema, userSummarySchema, 200],
    ["PUT", "/api/v1/users/:id/department", replaceDepartmentSchema, userSummarySchema, 200],
    ["POST", "/api/v1/departments", createDepartmentSchema, departmentSummarySchema, 201],
    ["GET", "/api/v1/departments/:id", null, departmentSummarySchema, 200],
    ["PATCH", "/api/v1/departments/:id", patchDepartmentSchema, departmentSummarySchema, 200],
    ["POST", "/api/v1/admin/users/:id/recovery-grants", issueAdminGrantSchema, adminRecoveryGrantSchema, 201],
] as const;
export function isAccountAdminRoute(path: string, method: string | null)
{
    return adminAccountDescriptors.some(([verb, target]) => method === verb && new RegExp("^" + target.replace(":id", "[^/]+") + "$").test(path));
}
export function registerAdminAccountRoutes(app: IAccountRouter, identity: IIdentityHttpDependencies, service: AccountService)
{
    for (const [method, path, , , status] of adminAccountDescriptors)
    {
        app.route(method, path, async ({ request, params }) =>
        {
            const actor = await requireAuthentication(request.headers.get("authorization"), identity.authenticate);
            if (method !== "GET" && !actor.roles.includes("ADMINISTRATOR")) throw new HttpError("FORBIDDEN");
            if (params?.id && !z.uuid().safeParse(params.id).success) throw new HttpError("NOT_FOUND");
            const id = params?.id?.toLowerCase() ?? "";
            const body = method === "GET" ? null : await accountBody(request);
            if (path.endsWith("/recovery-grants"))
            {
                const key = parseAccountBody(z.uuid(), request.headers.get("Idempotency-Key")).toLowerCase();
                return Response.json(adminRecoveryGrantSchema.parse(await service.IssueGrant(actor, id, parseAccountBody(issueAdminGrantSchema, body), key)), { status });
            }
            if (path === "/api/v1/users/search")
            {
                const result = await service.SearchUsers(actor, parseAccountBody(accountSearchSchema, body));
                return Response.json(z.array(userSummarySchema).parse(result.items.map((item) => item.summary)), { headers: { "X-Pagination": JSON.stringify(result.pagination) } });
            }
            if (path.startsWith("/api/v1/departments"))
            {
                const result = method === "GET" ? await service.ReadDepartment(actor, id) : method === "POST" ? await service.CreateDepartment(actor, parseAccountBody(createDepartmentSchema, body)) : await service.ChangeDepartment(actor, id, parseAccountBody(patchDepartmentSchema, body));
                if (!result) throw new HttpError("NOT_FOUND");
                const { version, ...summary } = result;
                return Response.json(departmentSummarySchema.parse(summary), { status, headers: { ETag: `"${version}"`, ...(method === "POST" ? { Location: `/api/v1/departments/${result.id}` } : {}) } });
            }
            const result = method === "GET" ? await service.ReadUser(actor, id)
                : path === "/api/v1/users" ? await service.CreateUser(actor, parseAccountBody(createUserSchema, body))
                : path.endsWith("/roles") ? await service.ChangeUser(actor, id, "roles", parseAccountBody(replaceRolesSchema, body))
                : path.endsWith("/department") ? await service.ChangeUser(actor, id, "department", parseAccountBody(replaceDepartmentSchema, body))
                : await service.ChangeUser(actor, id, "profile", parseAccountBody(patchUserSchema, body));
            return Response.json(userSummarySchema.parse(result.summary), { status, headers: { ETag: `"${result.account.version}"`, ...(path === "/api/v1/users" ? { Location: `/api/v1/users/${result.summary.id}` } : {}) } });
        }, { parse: "none" });
    }
}
