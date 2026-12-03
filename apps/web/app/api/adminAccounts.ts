import { z } from "zod";
import { accountSearchSchema, adminRecoveryGrantSchema, createDepartmentSchema, createUserSchema, departmentSummarySchema, issueAdminGrantSchema, patchDepartmentSchema, patchUserSchema, replaceDepartmentSchema, replaceRolesSchema, userSummarySchema } from "@workflow/contracts";
import { httpFor, httpPageFor, httpVersionedFor } from "./http";
export const adminAccountApi = {
    users: (input: unknown, signal: AbortSignal, generation: number) => httpPageFor("/v1/users/search", z.array(userSummarySchema), { method: "POST", body: accountSearchSchema.parse(input), signal, generation }),
    user: (id: string, generation: number, signal?: AbortSignal) => httpVersionedFor(`/v1/users/${id}`, userSummarySchema, { generation, signal }),
    createUser: (input: unknown, generation: number) => httpVersionedFor("/v1/users", userSummarySchema, { method: "POST", body: createUserSchema.parse(input), generation }),
    patchUser: (id: string, input: unknown, generation: number) => httpVersionedFor(`/v1/users/${id}`, userSummarySchema, { method: "PATCH", body: patchUserSchema.parse(input), generation }),
    roles: (id: string, input: unknown, generation: number) => httpVersionedFor(`/v1/users/${id}/roles`, userSummarySchema, { method: "PUT", body: replaceRolesSchema.parse(input), generation }),
    membership: (id: string, input: unknown, generation: number) => httpVersionedFor(`/v1/users/${id}/department`, userSummarySchema, { method: "PUT", body: replaceDepartmentSchema.parse(input), generation }),
    department: (id: string, generation: number, signal?: AbortSignal) => httpVersionedFor(`/v1/departments/${id}`, departmentSummarySchema, { generation, signal }),
    createDepartment: (input: unknown, generation: number) => httpVersionedFor("/v1/departments", departmentSummarySchema, { method: "POST", body: createDepartmentSchema.parse(input), generation }),
    patchDepartment: (id: string, input: unknown, generation: number) => httpVersionedFor(`/v1/departments/${id}`, departmentSummarySchema, { method: "PATCH", body: patchDepartmentSchema.parse(input), generation }),
    grant: (id: string, input: unknown, key: string, generation: number) => httpFor(`/v1/admin/users/${id}/recovery-grants`, adminRecoveryGrantSchema, { method: "POST", body: issueAdminGrantSchema.parse(input), headers: { "Idempotency-Key": key }, generation }),
};
