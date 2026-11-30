import { expect, test } from "vitest";
import { adminApprovalTaskSearchSchema, adminApprovalTaskSummarySchema, bulkDecisionRequestSchema, createDelegationSchema, delegationCandidateSchema, delegationCandidateSearchSchema, delegationSchema, reassignTaskSchema } from "../src";
const id = "10000000-0000-4000-8000-000000000001";
const other = "10000000-0000-4000-8000-000000000002";
test("RDB-CT-01 strict UTC delegation, explicit/dynamic scope and eligible lookup boundaries", () =>
{
    const body = { delegateUserId: id, startsAt: "2026-11-30T01:00:00Z", endsAt: "2026-12-01T01:00:00Z", scope: {} };
    expect(createDelegationSchema.safeParse(body).success).toBe(true);
    for (const value of [{ ...body, endsAt: body.startsAt }, { ...body, startsAt: "2026-11-30T08:00:00+07:00" }, { ...body, originalReviewerId: other }, { ...body, scope: { taskIds: [] } }, { ...body, scope: { taskIds: [id, id] } }]) expect(createDelegationSchema.safeParse(value).success).toBe(false);
    expect(delegationSchema.safeParse({ ...body, id, originalReviewerId: other, scope: { taskIds: [] }, version: 0, status: "ACTIVE" }).success).toBe(true);
    expect(delegationCandidateSearchSchema.safeParse({ scope: {}, permission: "ADMINISTRATOR" }).success).toBe(false);
    expect(delegationCandidateSchema.safeParse({ id, displayName: "Reviewer", email: "private@example.test" }).success).toBe(false);
});
test("RDB-CT-01 bulk rejects duplicate/case-duplicate/over-limit IDs and validates each decision", () =>
{
    const item = { taskId: id, decision: "APPROVE", expectedVersion: 0 };
    expect(bulkDecisionRequestSchema.safeParse({ items: [item, { ...item, taskId: other }] }).success).toBe(true);
    for (const items of [[], [item, item], Array.from({ length: 26 }, (_, index) => ({ ...item, taskId: `10000000-0000-4000-8000-${String(index + 1).padStart(12, "0")}` })), [{ ...item, decision: "REJECT", reason: "short" }]]) expect(bulkDecisionRequestSchema.safeParse({ items }).success).toBe(false);
});
test("RDB-CT-01 admin routing projection and query exclude confidential fields", () =>
{
    for (const input of [{ searchTerm: { name: "title", value: "private" } }, { search: [{ name: "requesterId", condition: "EQUAL", value: id }] }, { orderBy: "title asc" }, { search: [{ name: "dueAt", condition: "EQUAL", value: "2026-11-30T01:00:00Z" }] }]) expect(adminApprovalTaskSearchSchema.safeParse(input).success).toBe(false);
    const summary = { id, requestId: other, requestNumber: "REQ-1", stageNumber: 1, status: "WAITING", assignedReviewer: { id, displayName: "Reviewer" }, dueAt: null, overdue: false, version: 0, createdAt: "2026-11-30T00:00:00Z", updatedAt: "2026-11-30T00:00:00Z" };
    expect(adminApprovalTaskSummarySchema.safeParse(summary).success).toBe(true);
    expect(adminApprovalTaskSummarySchema.safeParse({ ...summary, title: "Confidential" }).success).toBe(false);
    expect(reassignTaskSchema.safeParse({ reviewerId: id, expectedVersion: 0, reason: "   " }).success).toBe(false);
});
