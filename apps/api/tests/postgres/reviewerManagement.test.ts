import { randomUUID } from "node:crypto";
import { afterAll, expect, test, vi } from "vitest";
import { and, eq, sql } from "drizzle-orm";
import { adminApprovalTaskSearchSchema, bulkDecisionRequestSchema, delegationCandidateSearchSchema, delegationSearchSchema, type CreateDelegation } from "@workflow/contracts";
import { AssignmentService } from "../../src/Applications/Assignments/AssignmentService";
import { ApprovalTaskService } from "../../src/Applications/Approvals/ApprovalTaskService";
import { businessDueAt } from "../../src/Domains/Sla/BusinessClock";
import { DecisionService } from "../../src/Applications/Approvals/DecisionService";
import { CommentService } from "../../src/Applications/Requests/CommentService";
import { AssignmentRepository, AssignmentUnitOfWork } from "../../src/Infrastructures/Database/Repositories/AssignmentRepository";
import { ApprovalTaskUnitOfWork } from "../../src/Infrastructures/Database/Repositories/ApprovalTaskRepository";
import { DecisionRepository, DecisionUnitOfWork } from "../../src/Infrastructures/Database/Repositories/DecisionRepository";
import { CommentUnitOfWork } from "../../src/Infrastructures/Database/Repositories/CommentRepository";
import { approvalDecisions, approvalSlots, assignmentIdempotencyRecords, assignmentEvents, approvalStages, requestAuditEvents, requestOutboxEvents, bulkDecisionBatches, configurationAuditEvents, requests, reviewerDelegations, users, userRoles } from "../../src/Infrastructures/Database/schema";
import { errorResponse } from "../../src/Presentations/errors";
import { createTestDatabase } from "../helpers/testDatabase";
import { managementFixture } from "../helpers/reviewerManagementFixture";
const database = createTestDatabase(), observer = createTestDatabase();
const db = database.connection;
const assignments = new AssignmentService(new AssignmentUnitOfWork(db));
const decisions = new DecisionService(new DecisionUnitOfWork(db));
const independent = new DecisionService(new DecisionUnitOfWork(observer.connection));
const queue = new ApprovalTaskService(new ApprovalTaskUnitOfWork(db));
const comments = new CommentService(new CommentUnitOfWork(db));
const describeFailure = (error: Parameters<typeof errorResponse>[0]) =>
{
    const { statusCode, code, message } = errorResponse(error, "UNKNOWN", "");
    return { statusCode, code, message };
};
function grant(delegateUserId: string, taskIds?: string[]): CreateDelegation
{
    return { delegateUserId, startsAt: new Date(Date.now() - 60_000).toISOString(), endsAt: new Date(Date.now() + 3_600_000).toISOString(), scope: taskIds ? { taskIds } : {} };
}
afterAll(async () =>
{
 await database.Close(); await observer.Close();
});

test("RDB-PG-01 audited reassignment preserves slot/deadline, replay and stale/no-partial effects", async () =>
{
    const item = await managementFixture(db), request = await item.submit(), task = request.currentApprovers[0]!;
    const before = (await db.select().from(approvalSlots).where(eq(approvalSlots.id, task.slotId)))[0]!;
    const key = randomUUID(), body = { reviewerId: item.replacement.id, reason: "Cover absence", expectedVersion: before.version };
    const result = await assignments.Reassign(item.admin.actor, task.slotId, body, key);
    expect(result).toMatchObject({ id: task.slotId, slotId: task.slotId, version: before.version + 1, dueAt: before.dueAt?.toISOString() ?? null, assignedReviewer: { id: item.replacement.id } });
    expect(await assignments.Reassign(item.admin.actor, task.slotId, body, key)).toEqual(result);
    await expect(assignments.Reassign(item.admin.actor, task.slotId, { ...body, reason: "Different" }, key)).rejects.toMatchObject({ code: "IDEMPOTENCY_CONFLICT" });
    await expect(assignments.Reassign(item.admin.actor, task.slotId, { ...body, reviewerId: item.original.id }, randomUUID())).rejects.toMatchObject({ code: "APPROVAL_TASK_STALE" });
    await expect(decisions.Decide(item.original.actor, task.slotId, { decision: "APPROVE", expectedVersion: 0 }, randomUUID())).rejects.toMatchObject({ code: "APPROVAL_TASK_STALE" });
    const events = await db.select().from(assignmentEvents).where(eq(assignmentEvents.slotId, task.slotId));
    expect(events).toHaveLength(1); expect(events[0]).toMatchObject({ oldReviewerId: item.original.id, newReviewerId: item.replacement.id, reason: body.reason, actorId: item.admin.id });
    await expect(db.update(assignmentEvents).set({ reason: "Rewrite" }).where(eq(assignmentEvents.id, events[0]!.id))).rejects.toBeDefined();
});
test("RDB-PG-02 explicit/dynamic scope covers future assignments only when authorized", async () =>
{
    const item = await managementFixture(db), first = await item.submit(), firstSlot = first.currentApprovers[0]!.slotId;
    const scoped = await assignments.Create(item.original.actor, grant(item.delegate.id, [firstSlot]), randomUUID());
    const future = await item.submit(), futureSlot = future.currentApprovers[0]!.slotId;
    await expect(queue.Read(item.delegate.actor, futureSlot)).rejects.toMatchObject({ code: "NOT_FOUND" });
    expect((await queue.Read(item.delegate.actor, firstSlot)).canCurrentUserDecide).toBe(true);
    await assignments.Create(item.original.actor, grant(item.delegate.id), randomUUID());
    expect((await queue.Read(item.delegate.actor, futureSlot)).canCurrentUserDecide).toBe(true);
    expect((await item.service.Read(item.delegate.actor, future.id)).id).toBe(future.id);
    expect((await item.service.Approvers(item.delegate.actor, future.id))).toHaveLength(1);
    await assignments.Revoke(item.original.actor, scoped.id, scoped.version);
    expect((await queue.Read(item.delegate.actor, firstSlot)).canCurrentUserDecide).toBe(true);
    const list = await assignments.Search(item.original.actor, delegationSearchSchema.parse({}));
    expect(list.items).toHaveLength(2); expect(list.items.some((row) => row.status === "REVOKED")).toBe(true);
    expect((await assignments.Search(item.replacement.actor, delegationSearchSchema.parse({}))).items).toEqual([]);
});
test("RDB-PG-02 self/requester/disabled/foreign/inherited delegation scopes are rejected", async () =>
{
    const item = await managementFixture(db), request = await item.submit(), id = request.currentApprovers[0]!.slotId;
    for (const body of [grant(item.original.id), grant(item.owner.id), grant(item.delegate.id, [randomUUID()])]) await expect(assignments.Create(item.original.actor, body, randomUUID())).rejects.toMatchObject({ code: "ASSIGNMENT_NOT_ELIGIBLE" });
    await db.update(users).set({ isActive: false }).where(eq(users.id, item.delegate.id));
    await expect(assignments.Create(item.original.actor, grant(item.delegate.id, [id]), randomUUID())).rejects.toMatchObject({ code: "ASSIGNMENT_NOT_ELIGIBLE" });
    await db.update(users).set({ isActive: true }).where(eq(users.id, item.delegate.id));
    await assignments.Create(item.original.actor, grant(item.delegate.id, [id]), randomUUID());
    await expect(assignments.Create(item.delegate.actor, grant(item.replacement.id, [id]), randomUUID())).rejects.toMatchObject({ code: "ASSIGNMENT_NOT_ELIGIBLE" });
    await expect(assignments.Create(item.original.actor, { ...grant(item.delegate.id), endsAt: new Date(Date.now() - 1000).toISOString(), startsAt: new Date(Date.now() - 2000).toISOString() }, randomUUID())).rejects.toMatchObject({ code: "VALIDATION_ERROR" });
});
test("RDB-CX-01 original/delegate contention shares exactly one vote and acting-for context", async () =>
{
    const item = await managementFixture(db), request = await item.submit(), id = request.currentApprovers[0]!.slotId;
    const delegation = await assignments.Create(item.original.actor, grant(item.delegate.id, [id]), randomUUID());
    const [before] = await db.select().from(approvalSlots).where(eq(approvalSlots.id, id));
    const [beforeRequest] = await db.select().from(requests).where(eq(requests.id, request.id));
    const results = await Promise.allSettled([decisions.Decide(item.original.actor, id, { decision: "APPROVE", expectedVersion: 0 }, randomUUID()), independent.Decide(item.delegate.actor, id, { decision: "APPROVE", expectedVersion: 0 }, randomUUID())]);
    expect(results.filter((result) => result.status === "fulfilled")).toHaveLength(1);
    expect(results.find((result) => result.status === "rejected")).toMatchObject({ reason: { code: "APPROVAL_TASK_STALE" } });
    const votes = await db.select().from(approvalDecisions).where(eq(approvalDecisions.slotId, id));
    expect(votes).toHaveLength(1);
    const delegated = results[1]!.status === "fulfilled";
    expect(votes[0]).toMatchObject({ actorId: delegated ? item.delegate.id : item.original.id, actingForId: delegated ? item.original.id : null, delegationId: delegated ? delegation.id : null });
    const [after] = await db.select().from(approvalSlots).where(eq(approvalSlots.id, id));
    expect(after).toMatchObject({ status: "APPROVED", version: before!.version + 1, reviewerId: item.original.id, dueAt: before!.dueAt });
    expect((await db.select().from(requests).where(eq(requests.id, request.id)))[0]).toMatchObject({ status: "APPROVED", version: beforeRequest!.version + 1 });
    expect(await db.select().from(approvalSlots).where(eq(approvalSlots.stageId, before!.stageId))).toHaveLength(1);
    expect(await db.select().from(assignmentEvents).where(eq(assignmentEvents.slotId, id))).toHaveLength(0);
    const audit = await db.select().from(requestAuditEvents).where(eq(requestAuditEvents.requestId, request.id));
    expect(audit.filter((event) => event.eventType === "DECISION_APPROVE")).toHaveLength(1);
    expect(audit.filter((event) => event.eventType === "REQUEST_APPROVED")).toHaveLength(1);
    const outbox = await db.select().from(requestOutboxEvents).where(sql`${requestOutboxEvents.payload}->>'requestId' = ${request.id}`);
    expect(outbox.filter((event) => event.eventType === "DECISION_APPROVE")).toHaveLength(1);
    expect(outbox.filter((event) => event.eventType === "APPROVAL_STAGE_ACTIVATED")).toHaveLength(0);
});
test("RDB-PG-02 delegate vote always retains original reviewer/delegation evidence", async () =>
{
    const item = await managementFixture(db), request = await item.submit(), id = request.currentApprovers[0]!.slotId;
    const delegation = await assignments.Create(item.original.actor, grant(item.delegate.id), randomUUID());
    const result = await decisions.Decide(item.delegate.actor, id, { decision: "APPROVE", expectedVersion: 0 }, randomUUID());
    expect(result.decidedBy).toBe(item.delegate.id);
    expect((await db.select().from(approvalDecisions).where(eq(approvalDecisions.slotId, id)))[0]).toMatchObject({ actorId: item.delegate.id, actingForId: item.original.id, delegationId: delegation.id });
});
test.each([false, true])("RDB-CX-01 actual reassignment/vote race, activation=%s", async (activation) =>
{
    const item = await managementFixture(db, { twoStage: activation }), request = await item.submit();
    const target = request.currentApprovers.find((slot) => slot.stageNumber === (activation ? 2 : 1))!;
    const first = request.currentApprovers.find((slot) => slot.stageNumber === 1)!;
    const [before] = await db.select().from(approvalSlots).where(eq(approvalSlots.id, target.slotId));
    const [beforeRequest] = await db.select().from(requests).where(eq(requests.id, request.id));
    const outcomes = await Promise.allSettled([
        assignments.Reassign(item.admin.actor, target.slotId, { reviewerId: item.replacement.id, reason: "Concurrent correction", expectedVersion: 0 }, randomUUID()),
        independent.Decide(item.original.actor, first.slotId, { decision: "APPROVE", expectedVersion: 0 }, randomUUID()),
    ]);
    const [assignment, vote] = outcomes;
    const assigned = assignment!.status === "fulfilled";
    const voted = vote!.status === "fulfilled";
    if (activation)
    {
        // Stage-one completion always succeeds. Activation increments the target version,
        // so the correction either precedes it or returns the documented stale conflict.
        expect(vote!.status).toBe("fulfilled");
        if (!assigned) expect(assignment).toMatchObject({ reason: { code: "APPROVAL_TASK_STALE" } });
    }
    else
    {
        expect([assigned, voted].filter(Boolean)).toHaveLength(1);
        expect(assigned ? vote : assignment).toMatchObject({ status: "rejected", reason: { code: "APPROVAL_TASK_STALE" } });
    }
    const [after] = await db.select().from(approvalSlots).where(eq(approvalSlots.id, target.slotId));
    expect(after).toMatchObject({
        id: before!.id, stageId: before!.stageId, assignmentKey: before!.assignmentKey,
        reviewerId: assigned ? item.replacement.id : item.original.id,
        version: activation ? (assigned ? 2 : 1) : 1,
        status: activation || assigned ? "ACTIONABLE" : "APPROVED",
    });
    if (activation) expect(before!.dueAt).toBeNull();
    else expect(after!.dueAt).toEqual(before!.dueAt);
    const [afterRequest] = await db.select().from(requests).where(eq(requests.id, request.id));
    expect(afterRequest).toMatchObject({ status: activation || assigned ? "PENDING" : "APPROVED", version: beforeRequest!.version + (voted ? 1 : 0) });
    const stages = await db.select().from(approvalStages).where(eq(approvalStages.cycleId, beforeRequest!.currentCycleId!)).orderBy(approvalStages.stageNumber);
    expect(stages.map((stage) => stage.status)).toEqual(activation ? ["COMPLETED", "ACTIVE"] : [assigned ? "ACTIVE" : "COMPLETED"]);
    const slots = await db.select().from(approvalSlots).where(sql`${approvalSlots.stageId} in (select id from approval_stages where cycle_id = ${beforeRequest!.currentCycleId})`);
    expect(slots.map((slot) => slot.id).sort()).toEqual([...new Set([first.slotId, target.slotId])].sort());
    if (activation)
    {
        expect(slots.find((slot) => slot.id === first.slotId)).toMatchObject({ status: "APPROVED", version: 1, reviewerId: item.original.id });
        expect(stages[1]!.activatedAt).not.toBeNull();
        expect(after!.dueAt).toEqual(businessDueAt(stages[1]!.activatedAt!, stages[1]!.slaBusinessMinutes));
    }
    const votes = await db.select().from(approvalDecisions).where(eq(approvalDecisions.slotId, first.slotId));
    expect(votes).toHaveLength(voted ? 1 : 0);
    if (voted) expect(votes[0]).toMatchObject({ actorId: item.original.id, actingForId: null, delegationId: null });
    if (activation) expect(await db.select().from(approvalDecisions).where(eq(approvalDecisions.slotId, target.slotId))).toHaveLength(0);
    const events = await db.select().from(assignmentEvents).where(eq(assignmentEvents.slotId, target.slotId));
    expect(events).toHaveLength(assigned ? 1 : 0);
    if (assigned) expect(events[0]).toMatchObject({ oldReviewerId: item.original.id, newReviewerId: item.replacement.id, version: 1, actorId: item.admin.id });
    const audit = await db.select().from(requestAuditEvents).where(eq(requestAuditEvents.requestId, request.id));
    expect(audit.filter((event) => event.eventType === "REVIEWER_REASSIGNED")).toHaveLength(assigned ? 1 : 0);
    expect(audit.filter((event) => event.eventType === "DECISION_APPROVE")).toHaveLength(voted ? 1 : 0);
    expect(audit.filter((event) => event.eventType === "REQUEST_APPROVED")).toHaveLength(!activation && voted ? 1 : 0);
    const outbox = await db.select().from(requestOutboxEvents).where(sql`${requestOutboxEvents.payload}->>'requestId' = ${request.id}`);
    expect(outbox.filter((event) => event.eventType === "APPROVAL_STAGE_ACTIVATED")).toHaveLength(activation ? 1 : 0);
    expect(outbox.filter((event) => event.eventType === "DECISION_APPROVE")).toHaveLength(voted ? 1 : 0);
});
test.each(["reassignment first", "activation first"])("second stage activation: %s", async (order) =>
{
    const item = await managementFixture(db, { twoStage: true });
    const request = await item.submit();
    const first = request.currentApprovers.find((slot) => slot.stageNumber === 1)!;
    const second = request.currentApprovers.find((slot) => slot.stageNumber === 2)!;
    const [beforeRequest] = await db.select().from(requests).where(eq(requests.id, request.id));
    const assignFirst = order === "reassignment first";
    const assign = () => assignments.Reassign(item.admin.actor, second.slotId, { reviewerId: item.replacement.id, reason: "Correct routing", expectedVersion: 0 }, randomUUID());
    const activate = () => independent.Decide(item.original.actor, first.slotId, { decision: "APPROVE", expectedVersion: 0 }, randomUUID());
    if (assignFirst) await assign();
    await activate();
    if (!assignFirst) await expect(assign()).rejects.toMatchObject({ code: "APPROVAL_TASK_STALE" });

    const [afterRequest] = await db.select().from(requests).where(eq(requests.id, request.id));
    expect(afterRequest).toMatchObject({ status: "PENDING", version: beforeRequest!.version + 1 });
    const [firstSlot] = await db.select().from(approvalSlots).where(eq(approvalSlots.id, first.slotId));
    expect(firstSlot).toMatchObject({ status: "APPROVED", version: 1, reviewerId: item.original.id });
    const [target] = await db.select().from(approvalSlots).where(eq(approvalSlots.id, second.slotId));
    expect(target).toMatchObject({ status: "ACTIONABLE", version: assignFirst ? 2 : 1, reviewerId: assignFirst ? item.replacement.id : item.original.id });
    const [stage] = await db.select().from(approvalStages).where(eq(approvalStages.id, target!.stageId));
    expect(stage).toMatchObject({ stageNumber: 2, status: "ACTIVE" });
    const slots = await db.select({ id: approvalSlots.id }).from(approvalSlots).innerJoin(approvalStages, eq(approvalStages.id, approvalSlots.stageId)).where(eq(approvalStages.cycleId, stage!.cycleId));
    expect(slots.map((slot) => slot.id).sort()).toEqual([first.slotId, second.slotId].sort());
    expect(await db.select().from(approvalDecisions).where(eq(approvalDecisions.slotId, first.slotId))).toHaveLength(1);
    expect(await db.select().from(approvalDecisions).where(eq(approvalDecisions.slotId, second.slotId))).toHaveLength(0);
    expect(await db.select().from(assignmentEvents).where(eq(assignmentEvents.slotId, second.slotId))).toHaveLength(assignFirst ? 1 : 0);
    expect(await db.select().from(requestAuditEvents).where(and(eq(requestAuditEvents.requestId, request.id), eq(requestAuditEvents.eventType, "DECISION_APPROVE")))).toHaveLength(1);
    expect(await db.select().from(requestOutboxEvents).where(and(eq(requestOutboxEvents.eventType, "APPROVAL_STAGE_ACTIVATED"), sql`${requestOutboxEvents.payload}->>'cycleId' = ${stage!.cycleId}`))).toHaveLength(1);
});
test("RDB-PG-03 mixed bulk results, concurrent replay, restart and immutable original outcomes", async () =>
{
    const item = await managementFixture(db), first = await item.submit(), second = await item.submit(), third = await item.submit();
    const ids = [first, second, third].map((request) => request.currentApprovers[0]!.slotId);
    await assignments.Reassign(item.admin.actor, ids[1]!, { reviewerId: item.replacement.id, reason: "Move", expectedVersion: 0 }, randomUUID());
    const body = bulkDecisionRequestSchema.parse({ items: [{ taskId: ids[0], decision: "APPROVE", expectedVersion: 0 }, { taskId: ids[1], decision: "APPROVE", expectedVersion: 0 }, { taskId: ids[2], decision: "APPROVE", expectedVersion: 9 }, { taskId: randomUUID(), decision: "APPROVE", expectedVersion: 0 }] });
    const key = randomUUID();
    const [result, replay] = await Promise.all([decisions.Bulk(item.original.actor, body, key, describeFailure), independent.Bulk(item.original.actor, body, key, describeFailure)]);
    expect(result).toEqual(replay); expect(result).toMatchObject({ succeeded: 1, failed: 3 });
    expect(result.results.map((row) => row.taskId)).toEqual(body.items.map((row) => row.taskId));
    expect(await new DecisionService(new DecisionUnitOfWork(db)).Bulk(item.original.actor, body, key, describeFailure)).toEqual(result);
    await expect(decisions.Bulk(item.original.actor, { items: body.items.slice(0, 1) }, key, describeFailure)).rejects.toMatchObject({ code: "IDEMPOTENCY_CONFLICT" });
    expect(await db.select().from(approvalDecisions).where(eq(approvalDecisions.slotId, ids[0]!))).toHaveLength(1);
    await expect(db.update(bulkDecisionBatches).set({ results: [] }).where(and(eq(bulkDecisionBatches.actorId, item.original.id), eq(bulkDecisionBatches.key, key)))).rejects.toBeDefined();
});
test("RDB-PG-03 interrupted batch resumes missing items, never recasts accepted vote", async () =>
{
    const item = await managementFixture(db), first = await item.submit(), second = await item.submit();
    const body = bulkDecisionRequestSchema.parse({ items: [first, second].map((request) => ({ taskId: request.currentApprovers[0]!.slotId, decision: "APPROVE", expectedVersion: 0 })) });
    const key = randomUUID();
    const original = DecisionRepository.prototype.CompleteItem;
    let count = 0;
    const spy = vi.spyOn(DecisionRepository.prototype, "CompleteItem").mockImplementation(async function (this: DecisionRepository, ...args)
    {
        if (++count === 2) throw new Error("Simulated process interruption");
        return original.apply(this, args);
    });
    await expect(decisions.Bulk(item.original.actor, body, key, describeFailure)).rejects.toThrow("Simulated process interruption");
    spy.mockRestore();
    const before = (await db.select().from(bulkDecisionBatches).where(and(eq(bulkDecisionBatches.actorId, item.original.id), eq(bulkDecisionBatches.key, key))))[0]!;
    expect(before.results).toHaveLength(1);
    expect(await independent.Bulk(item.original.actor, body, key, describeFailure)).toMatchObject({ succeeded: 2, failed: 0 });
    expect((await db.select().from(approvalDecisions).where(sql`${approvalDecisions.slotId} in (${body.items[0]!.taskId},${body.items[1]!.taskId})`))).toHaveLength(2);
});
test("RDB-API-01 routing minimal projection/default/WAITING and scoped eligible candidate search", async () =>
{
    const item = await managementFixture(db, { twoStage: true }), request = await item.submit();
    const first = request.currentApprovers.find((row) => row.stageNumber === 1)!, future = request.currentApprovers.find((row) => row.stageNumber === 2)!;
    await db.update(approvalSlots).set({ dueAt: new Date(Date.now() - 10_000) }).where(eq(approvalSlots.id, first.slotId));
    const result = await assignments.AdminSearch(item.admin.actor, adminApprovalTaskSearchSchema.parse({ searchTerm: { name: "requestNumber", value: request.requestNumber } }));
    expect(result.items).toHaveLength(1); expect(result.items[0]).toMatchObject({ id: first.slotId, overdue: true, status: "ACTIONABLE" });
    expect(Object.keys(result.items[0]!).sort()).toEqual(["id", "requestId", "requestNumber", "stageNumber", "status", "assignedReviewer", "dueAt", "overdue", "version", "createdAt", "updatedAt"].sort());
    const waiting = await assignments.AdminSearch(item.admin.actor, adminApprovalTaskSearchSchema.parse({ search: [{ name: "status", condition: "EQUAL", value: "WAITING" }], searchTerm: { name: "requestNumber", value: request.requestNumber } }));
    expect(waiting.items).toHaveLength(1); expect(waiting.items[0]).toMatchObject({ id: future.slotId, overdue: false });
    await expect(assignments.AdminSearch(item.original.actor, adminApprovalTaskSearchSchema.parse({}))).rejects.toMatchObject({ code: "FORBIDDEN" });
    await expect(item.service.Read(item.admin.actor, request.id)).rejects.toMatchObject({ code: "NOT_FOUND" });
    const candidates = await assignments.Candidates(item.original.actor, delegationCandidateSearchSchema.parse({ scope: { taskIds: [first.slotId] }, searchTerm: { name: "displayName", value: item.delegate.displayName } }));
    expect(candidates.items.some((row) => row.id === item.delegate.id)).toBe(true);
    expect(candidates.items.some((row) => row.id === item.original.id || row.id === item.owner.id)).toBe(false);
    expect(candidates.items.every((row) => Object.keys(row).length === 2)).toBe(true);
    await expect(assignments.Candidates(item.admin.actor, delegationCandidateSearchSchema.parse({}))).rejects.toMatchObject({ code: "FORBIDDEN" });
});
test("RDB-PG-02 revocation owner/admin version and persisted eligibility changes", async () =>
{
    const item = await managementFixture(db), request = await item.submit(), slotId = request.currentApprovers[0]!.slotId;
    const delegation = await assignments.Create(item.original.actor, grant(item.delegate.id, [slotId]), randomUUID());
    await expect(assignments.Revoke(item.replacement.actor, delegation.id, 0)).rejects.toMatchObject({ code: "NOT_FOUND" });
    await expect(assignments.Revoke(item.original.actor, delegation.id, 9)).rejects.toMatchObject({ code: "APPROVAL_TASK_STALE" });
    await db.delete(userRoles).where(and(eq(userRoles.userId, item.original.id), eq(userRoles.roleCode, "REVIEWER")));
    await expect(comments.ListComments(item.delegate.actor, request.id, { pageNumber: 1, pageSize: 20 })).rejects.toMatchObject({ code: "NOT_FOUND" });
    await db.insert(userRoles).values({ userId: item.original.id, roleCode: "REVIEWER" });
    expect((await assignments.Revoke(item.admin.actor, delegation.id, 0)).status).toBe("REVOKED");
    expect(await db.select().from(configurationAuditEvents).where(eq(configurationAuditEvents.resourceId, delegation.id))).toHaveLength(2);
    expect((await db.select().from(reviewerDelegations).where(eq(reviewerDelegations.id, delegation.id)))[0]!.version).toBe(1);
});


test("RDB-CX-01 delegation expiry is rechecked after a workflow lock wait", async () =>
{
    const item = await managementFixture(db), request = await item.submit(), id = request.currentApprovers[0]!.slotId;
    await assignments.Create(item.original.actor, { ...grant(item.delegate.id, [id]), endsAt: new Date(Date.now() + 500).toISOString() }, randomUUID());
    let signalLocked!: () => void, unlock!: () => void;
    const locked = new Promise<void>((resolve) =>
{
 signalLocked = resolve;
});
    const release = new Promise<void>((resolve) =>
{
 unlock = resolve;
});
    const blocker = observer.connection.transaction(async (transaction) =>
    {
        await transaction.select().from(requests).where(eq(requests.id, request.id)).for("update");
        signalLocked(); await release;
    });
    await locked;
    const attempt = decisions.Decide(item.delegate.actor, id, { decision: "APPROVE", expectedVersion: 0 }, randomUUID()).then(() => null, (error: unknown) => error);
    await new Promise((resolve) => setTimeout(resolve, 600));
    unlock(); await blocker;
    expect(await attempt).toMatchObject({ code: "NOT_FOUND" });
    expect(await db.select().from(approvalDecisions).where(eq(approvalDecisions.slotId, id))).toHaveLength(0);
});

test("delegation creation atomically replays across concurrency, restart and later revocation", async () =>
{
    const item = await managementFixture(db);
    const one = await item.submit(), two = await item.submit();
    const ids = [one.currentApprovers[0]!.slotId, two.currentApprovers[0]!.slotId];
    const body = grant(item.delegate.id, ids), key = randomUUID();
    const other = new AssignmentService(new AssignmentUnitOfWork(observer.connection));
    const [accepted, concurrent] = await Promise.all([
        assignments.Create(item.original.actor, body, key),
        other.Create(item.original.actor, { ...body, scope: { taskIds: [...ids].reverse() } }, key),
    ]);
    expect(concurrent).toEqual(accepted);
    expect(await db.select().from(reviewerDelegations).where(eq(reviewerDelegations.originalReviewerId, item.original.id))).toHaveLength(1);
    expect(await db.select().from(configurationAuditEvents).where(and(eq(configurationAuditEvents.resourceId, accepted.id), eq(configurationAuditEvents.action, "DELEGATION_CREATED")))).toHaveLength(1);
    await expect(other.Create(item.original.actor, { ...body, delegateUserId: item.replacement.id }, key)).rejects.toMatchObject({ code: "IDEMPOTENCY_CONFLICT" });
    await assignments.Revoke(item.original.actor, accepted.id, 0);
    expect(await other.Create(item.original.actor, body, key)).toEqual(accepted);
    expect((await db.select().from(reviewerDelegations).where(eq(reviewerDelegations.id, accepted.id)))[0]!.revokedAt).not.toBeNull();
    const separate = await other.Create(item.original.actor, body, randomUUID());
    expect(separate.id).not.toBe(accepted.id);
    const otherActor = await other.Create(item.replacement.actor, grant(item.delegate.id), key);
    expect(otherActor.originalReviewerId).toBe(item.replacement.id);
    expect(otherActor.id).not.toBe(accepted.id);
});
test("delegation creation failure rolls back grant, audit and reply before retry", async () =>
{
    const item = await managementFixture(db), body = grant(item.delegate.id), key = randomUUID();
    const create = AssignmentRepository.prototype.Create;
    const spy = vi.spyOn(AssignmentRepository.prototype, "Create").mockImplementationOnce(async function (this: AssignmentRepository, ...args)
    {
        await create.apply(this, args);
        throw new Error("Simulated transaction interruption");
    });
    try
    {
        await expect(assignments.Create(item.original.actor, body, key)).rejects.toThrow("Simulated transaction interruption");
    }
    finally
    {
        spy.mockRestore();
    }
    expect(await db.select().from(reviewerDelegations).where(eq(reviewerDelegations.originalReviewerId, item.original.id))).toHaveLength(0);
    expect(await db.select().from(configurationAuditEvents).where(and(eq(configurationAuditEvents.actorId, item.original.id), eq(configurationAuditEvents.action, "DELEGATION_CREATED")))).toHaveLength(0);
    expect(await db.select().from(assignmentIdempotencyRecords).where(and(eq(assignmentIdempotencyRecords.actorId, item.original.id), eq(assignmentIdempotencyRecords.key, key)))).toHaveLength(0);
    const accepted = await assignments.Create(item.original.actor, body, key);
    expect(await assignments.Create(item.original.actor, body, key)).toEqual(accepted);
    expect(await db.select().from(reviewerDelegations).where(eq(reviewerDelegations.originalReviewerId, item.original.id))).toHaveLength(1);
});
