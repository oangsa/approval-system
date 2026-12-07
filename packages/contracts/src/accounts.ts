import { utcDateTimeSchema } from "./utcDateTime";
import { z } from "zod";
import { loginRequestSchema, userSummarySchema, userRoleSchema } from "./auth";

const id = z.uuid().transform((value) => value.toLowerCase());
const text = z.string().trim().min(1).max(200);
const version = z.number().int().nonnegative();
export const newPasswordSchema = z.string().min(8, "Use at least 8 characters").max(1024);
export const registerRequestSchema = z.strictObject({ email: loginRequestSchema.shape.email, password: newPasswordSchema, displayName: text });
export const recoveryCodesResponseSchema = z.strictObject({ recoveryCodes: z.array(z.string().min(1)).length(10) });
export const registerResponseSchema = z.strictObject({ user: userSummarySchema, recoveryCodes: recoveryCodesResponseSchema.shape.recoveryCodes });
export const recoveryPasswordSchema = z.strictObject({ email: loginRequestSchema.shape.email, recoveryCode: z.string().min(1).max(256), newPassword: newPasswordSchema });
export const redeemAdminGrantSchema = z.strictObject({ email: loginRequestSchema.shape.email, oneTimeCode: z.string().min(1).max(256), newPassword: newPasswordSchema });
export const regenerateCodesSchema = z.strictObject({ currentPassword: z.string().min(1).max(1024) });
export const changePasswordSchema = regenerateCodesSchema.extend({ newPassword: newPasswordSchema });
export const approvedRolesSchema = z.array(userRoleSchema).min(1).max(3).refine((values) => new Set(values).size === values.length, "Roles must be distinct");
export const createUserSchema = z.strictObject({ email: loginRequestSchema.shape.email, displayName: text, initialPassword: newPasswordSchema, roles: approvedRolesSchema.default(["REQUESTER"]), departmentId: id.nullable().optional() });
export const patchUserSchema = z.strictObject({ displayName: text.optional(), isActive: z.boolean().optional(), expectedVersion: version }).refine((value) => value.displayName !== undefined || value.isActive !== undefined, "Choose a change");
export const replaceRolesSchema = z.strictObject({ roles: approvedRolesSchema, expectedVersion: version });
export const replaceDepartmentSchema = z.strictObject({ departmentId: id.nullable(), expectedVersion: version });
export const createDepartmentSchema = z.strictObject({ code: z.string().trim().min(1).max(100).regex(/^[A-Za-z0-9][A-Za-z0-9_-]*$/).transform((value) => value.toUpperCase()), name: text });
export const patchDepartmentSchema = z.strictObject({ name: text.optional(), isActive: z.boolean().optional(), expectedVersion: version }).refine((value) => value.name !== undefined || value.isActive !== undefined, "Choose a change");
export const issueAdminGrantSchema = z.strictObject({ verificationAttestation: z.string().trim().min(1).max(2000), reason: z.string().trim().min(1).max(2000), expectedVersion: version });
export const adminRecoveryGrantSchema = z.strictObject({ grantId: id, expiresAt: utcDateTimeSchema, oneTimeCode: z.string().min(1).nullable() });
export const accountSearchSchema = z.strictObject({
    pageNumber: z.number().int().min(1).max(10000).default(1),
    pageSize: z.number().int().min(1).max(100).default(20),
    search: z.array(z.discriminatedUnion("name", [
        z.strictObject({ name: z.literal("isActive"), condition: z.literal("EQUAL"), value: z.boolean() }),
        z.strictObject({ name: z.literal("role"), condition: z.literal("EQUAL"), value: userRoleSchema }),
        z.strictObject({ name: z.literal("departmentId"), condition: z.literal("EQUAL"), value: id }),
    ])).max(3).default([]),
    searchTerm: z.strictObject({ name: z.enum(["email", "displayName", "email,displayName", "displayName,email"]), value: z.string().trim().min(1).max(100) }).optional(),
    orderBy: z.enum(["displayName asc", "displayName desc", "email asc", "email desc", "createdAt asc", "createdAt desc"]).default("displayName asc"),
});
export type RegisterRequest = z.infer<typeof registerRequestSchema>;
export type CreateUser = z.infer<typeof createUserSchema>;
export type PatchUser = z.infer<typeof patchUserSchema>;
export type ReplaceRoles = z.infer<typeof replaceRolesSchema>;
export type ReplaceDepartment = z.infer<typeof replaceDepartmentSchema>;
export type CreateDepartment = z.infer<typeof createDepartmentSchema>;
export type PatchDepartment = z.infer<typeof patchDepartmentSchema>;
export type IssueAdminGrant = z.infer<typeof issueAdminGrantSchema>;
export type AccountSearch = z.infer<typeof accountSearchSchema>;
// Public session identity projections remain the existing schemas.
export { userSummarySchema };
