import { utcDateTimeSchema } from "./utcDateTime";
import { z } from "zod";
import { decisionRequestSchema, decisionResultSchema } from "./decisions";

const id = z.uuid().transform((value) => value.toLowerCase());
const version = z.number().int().nonnegative();
const utc = utcDateTimeSchema;
const taskIds = z.array(id).min(1).max(100).refine((values) => new Set(values).size === values.length, "Task IDs must be distinct");
const scope = z.strictObject({ taskIds: taskIds.optional() });
const paging = { pageNumber: z.number().int().min(1).max(10000).default(1), pageSize: z.number().int().min(1).max(100).default(20) };
const text = z.string().trim().min(1).max(100);
export const reassignTaskSchema = z.strictObject({ reviewerId: id, reason: z.string().trim().min(1).max(4000), expectedVersion: version });
export const createDelegationSchema = z.strictObject({ delegateUserId: id, startsAt: utc, endsAt: utc, scope }).refine((value) => Date.parse(value.endsAt) > Date.parse(value.startsAt), { path: ["endsAt"], message: "End must be after start" });
export const revokeDelegationSchema = z.strictObject({ expectedVersion: version });
export const delegationStatusSchema = z.enum(["ACTIVE", "SCHEDULED", "EXPIRED", "REVOKED"]);
export const delegationSchema = z.strictObject({ id, originalReviewerId: id, delegateUserId: id, startsAt: utc, endsAt: utc, scope: z.strictObject({ taskIds: z.array(id) }), status: delegationStatusSchema, version });
export const delegationSearchSchema = z.strictObject({
    ...paging,
    search: z.array(z.union([
        z.strictObject({ name: z.literal("status"), condition: z.literal("EQUAL"), value: delegationStatusSchema }),
        z.strictObject({ name: z.enum(["startsAt", "endsAt"]), condition: z.enum(["GREATEROREQUAL", "LESSEROREQUAL"]), value: utc }),
    ])).max(20).default([]),
    orderBy: z.enum(["startsAt asc", "startsAt desc", "endsAt asc", "endsAt desc"]).default("startsAt desc"),
});
export const delegationCandidateSchema = z.strictObject({ id, displayName: z.string() });
export const delegationCandidateSearchSchema = z.strictObject({
    ...paging, scope: scope.default({}), search: z.array(z.never()).max(0).default([]),
    searchTerm: z.strictObject({ name: z.literal("displayName"), value: text }).optional(),
    orderBy: z.enum(["displayName asc", "displayName desc"]).default("displayName asc"),
});
export const bulkDecisionRequestSchema = z.strictObject({
    items: z.array(decisionRequestSchema.safeExtend({ taskId: id })).min(1).max(25),
}).refine((body) => new Set(body.items.map((item) => item.taskId)).size === body.items.length, { path: ["items"], message: "Task IDs must be distinct" });
export const bulkDecisionItemSchema = z.discriminatedUnion("ok", [
    z.strictObject({ taskId: id, ok: z.literal(true), result: decisionResultSchema }),
    z.strictObject({ taskId: id, ok: z.literal(false), error: z.strictObject({ statusCode: z.number().int().min(400).max(599), code: z.string(), message: z.string() }) }),
]);
export const bulkDecisionResultSchema = z.strictObject({ results: z.array(bulkDecisionItemSchema), succeeded: z.number().int().nonnegative(), failed: z.number().int().nonnegative() });
export const adminApprovalTaskSummarySchema = z.strictObject({
    id, requestId: id, requestNumber: z.string(), stageNumber: z.union([z.literal(1), z.literal(2)]), status: z.enum(["WAITING", "ACTIONABLE"]),
    assignedReviewer: delegationCandidateSchema, dueAt: utc.nullable(), overdue: z.boolean(), version, createdAt: utc, updatedAt: utc,
});
export const adminApprovalTaskSearchSchema = z.strictObject({
    ...paging,
    search: z.array(z.union([
        z.strictObject({ name: z.literal("status"), condition: z.enum(["EQUAL", "NOTEQUAL"]), value: z.enum(["WAITING", "ACTIONABLE"]) }),
        z.strictObject({ name: z.literal("overdue"), condition: z.literal("EQUAL"), value: z.boolean() }),
        z.strictObject({ name: z.literal("stageNumber"), condition: z.literal("EQUAL"), value: z.union([z.literal(1), z.literal(2)]) }),
        z.strictObject({ name: z.literal("assignedReviewerId"), condition: z.literal("EQUAL"), value: id }),
        z.strictObject({ name: z.literal("dueAt"), condition: z.enum(["GREATER", "LESSER", "GREATEROREQUAL", "LESSEROREQUAL"]), value: utc }),
        z.strictObject({ name: z.literal("dueAt"), condition: z.enum(["ISNULL", "ISNOTNULL"]) }),
        z.strictObject({ name: z.literal("requestNumber"), condition: z.enum(["EQUAL", "CONTAINS", "STARTWITH"]), value: text }),
    ])).max(20).default([]),
    searchTerm: z.strictObject({ name: z.literal("requestNumber"), value: text }).optional(),
    orderBy: z.enum(["dueAt asc", "dueAt desc", "updatedAt asc", "updatedAt desc", "createdAt asc", "createdAt desc", "requestNumber asc", "requestNumber desc"]).default("dueAt asc"),
});
export type ReassignTask = z.infer<typeof reassignTaskSchema>;
export type CreateDelegation = z.infer<typeof createDelegationSchema>;
export type DelegationDTO = z.infer<typeof delegationSchema>;
export type DelegationSearch = z.infer<typeof delegationSearchSchema>;
export type DelegationCandidate = z.infer<typeof delegationCandidateSchema>;
export type DelegationCandidateSearch = z.infer<typeof delegationCandidateSearchSchema>;
export type BulkDecisionRequest = z.infer<typeof bulkDecisionRequestSchema>;
export type BulkDecisionItem = z.infer<typeof bulkDecisionItemSchema>;
export type BulkDecisionResult = z.infer<typeof bulkDecisionResultSchema>;
export type AdminApprovalTaskSummary = z.infer<typeof adminApprovalTaskSummarySchema>;
export type AdminApprovalTaskSearch = z.infer<typeof adminApprovalTaskSearchSchema>;
