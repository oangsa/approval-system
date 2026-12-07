import { RequestAccessPolicy } from "../../../Domains/Requests/RequestAccessPolicy";
import { lockApprovalSlot } from "./LockApprovalSlot";
import { readSlotDelegations } from "./ReviewerAuthority";
import { randomUUID } from "node:crypto";
import { and, asc, count, eq, inArray, sql } from "drizzle-orm";
import { z } from "zod";
import { auditTimelineItemSchema, decisionResultSchema, type DecisionRequest, type TimelineQuery } from "@workflow/contracts";
import type { IActor } from "../../../Domains/Identity/Identity";
import { ApprovalTaskError } from "../../../Domains/Approvals/ApprovalTaskRules";
import type { IDecisionRepository, IDecisionUnitOfWork } from "../../../Domains/Approvals/DecisionPorts";
import type { IDecisionState, IDecisionTransition } from "../../../Domains/Approvals/DecisionRules";
import { businessDueAt } from "../../../Domains/Sla/BusinessClock";
import { buildRequestTerminalNotification, buildTaskAssignedNotification, type INotificationIntent } from "../../../Domains/Notifications/NotificationRules";
import type { Database } from "../Database";
import { approvalCycles, approvalDecisions, approvalSlots, approvalStages, decisionIdempotencyRecords, assignmentEvents, bulkDecisionBatches, requestAuditEvents, requestOutboxEvents, requestItems, requestRevisions, requests, users } from "../schema";
import { insertWorkflowNotifications } from "./NotificationEventWriter";
import { RequestRepository } from "./RequestRepository";

type Connection = Database["connection"];
type Transaction = Parameters<Parameters<Connection["transaction"]>[0]>[0];
const planSchema = z.object({ policy: z.object({ stages: z.array(z.object({ stageNumber: z.union([z.literal(1), z.literal(2)]), reviewerAssignmentKeys: z.array(z.string()).min(1) })).min(1).max(2) }), assignments: z.array(z.object({ assignmentKey: z.string(), reviewerId: z.string() })) });
export class DecisionRepository implements IDecisionRepository
{
    constructor(private readonly db: Transaction, private readonly now: () => Date = () => new Date())
    {}
    public CurrentActor(actor: IActor)
    {
        return new RequestRepository(this.db).CurrentActor(actor);
    }
    public async Replay(actorId: string, scope: string, key: string, hash: string)
    {
        await this.db.execute(sql`select pg_advisory_xact_lock(hashtextextended(${`${actorId}:${scope}:${key}`}, 0))`);
        const row = (await this.db.select().from(decisionIdempotencyRecords).where(and(eq(decisionIdempotencyRecords.actorId, actorId), eq(decisionIdempotencyRecords.scope, scope), eq(decisionIdempotencyRecords.key, key))))[0];
        if (!row) return null;
        if (row.bodyHash !== hash) throw new ApprovalTaskError("IDEMPOTENCY_CONFLICT");
        return decisionResultSchema.parse(row.response);
    }
    public async Complete(actorId: string, scope: string, key: string, hash: string, result: import("@workflow/contracts").DecisionResult)
    {
        await this.db.insert(decisionIdempotencyRecords).values({ actorId, scope, key, bodyHash: hash, response: result });
    }
    public async Lock(actor: IActor, taskId: string): Promise<IDecisionState>
    {
        const { request, cycle, stages, slots, slot, stage } = await lockApprovalSlot(this.db, taskId);
        if (actor.account.id === request.requesterId) throw new ApprovalTaskError("SELF_APPROVAL_FORBIDDEN");
        const delegation = (await readSlotDelegations(this.db, actor.account.id, [slot])).get(taskId);
        if (slot.reviewerId !== actor.account.id && !delegation)
        {
            // Assignment history establishes former direct authority. Grant existence alone
            // cannot establish that a delegate was ever eligible for this slot.
            const former = await this.db.select({ id: assignmentEvents.id }).from(assignmentEvents).where(and(eq(assignmentEvents.slotId, taskId), eq(assignmentEvents.oldReviewerId, actor.account.id))).limit(1);
            throw new ApprovalTaskError(former.length ? "APPROVAL_TASK_STALE" : "NOT_FOUND");
        }
        const plan = planSchema.safeParse(cycle.snapshot);
        if (!plan.success || plan.data.policy.stages.length !== stages.length) throw new ApprovalTaskError("INVALID_REQUEST_TRANSITION");
        for (const stage of stages)
        {
            const keys = plan.data.policy.stages.find((configured) => configured.stageNumber === stage.stageNumber)?.reviewerAssignmentKeys ?? [];
            // Snapshot tuples determine immutable required counts; persisted slots hold the effective reviewer.
            const expected = new Map(keys.map((key) => [key, new Set(plan.data.assignments.filter((item) => item.assignmentKey === key).map((item) => item.reviewerId)).size]));
            const actual = slots.filter((item) => item.stageId === stage.id);
            if (actual.length !== [...expected.values()].reduce((total, count) => total + count, 0) || [...expected].some(([key, count]) => count === 0 || actual.filter((item) => item.assignmentKey === key).length !== count) || actual.some((item) => !expected.has(item.assignmentKey))) throw new ApprovalTaskError("INVALID_REQUEST_TRANSITION");
        }
        return { delegationId: slot.reviewerId !== actor.account.id ? delegation?.id : undefined, requestId: request.id, cycleId: cycle.id, revisionId: cycle.revisionId, requestVersion: request.version,
            stages: stages.map((item) => ({ ...item, requiredKeys: plan.data.policy.stages.find((configured) => configured.stageNumber === item.stageNumber)?.reviewerAssignmentKeys ?? [] })), slots,
            context: { actorId: actor.account.id, roles: actor.roles, isActive: actor.account.isActive, requesterId: request.requesterId, requestStatus: request.status,
                currentCycleId: request.currentCycleId, slotCycleId: cycle.id, cycleIsActive: cycle.isActive, slotRevisionId: cycle.revisionId,
                submittedRevisionId: request.submittedRevisionId, stageStatus: stage.status, slotStatus: slot.status, assignedReviewerId: slot.reviewerId,
                expectedVersion: slot.version, slotVersion: slot.version, delegationValid: !!delegation } };
    }
    public async Save(actorId: string, taskId: string, body: DecisionRequest, state: IDecisionState, transition: IDecisionTransition)
    {
        const decisionId = randomUUID(), now = this.now();
        await this.db.insert(approvalDecisions).values({ id: decisionId, slotId: taskId, actorId, actingForId: state.delegationId ? state.context.assignedReviewerId : null, delegationId: state.delegationId ?? null, decision: body.decision, reason: body.reason ?? null, decidedAt: now });
        await this.db.update(approvalSlots).set({ updatedAt: now, status: body.decision === "APPROVE" ? "APPROVED" : body.decision === "RETURN" ? "RETURNED" : "REJECTED", version: body.expectedVersion + 1 }).where(eq(approvalSlots.id, taskId));
        if (transition.stageComplete) await this.db.update(approvalStages).set({ status: body.decision === "REJECT" ? "REJECTED" : body.decision === "RETURN" ? "CANCELLED" : "COMPLETED" }).where(eq(approvalStages.id, transition.stageId));
        let activatedStage2: { stageNumber: 1 | 2; slots: { id: string; reviewerId: string }[] } | null = null;
        if (body.decision === "APPROVE" && transition.stageComplete && transition.requestStatus === "PENDING")
        {
            const next = state.stages.find((item) => item.stageNumber === transition.currentStageNumber)!;
            const activatedAt = now;
            const dueAt = businessDueAt(activatedAt, next.slaBusinessMinutes);
            await this.db.update(approvalStages).set({ status: "ACTIVE", activatedAt }).where(and(eq(approvalStages.id, next.id), eq(approvalStages.status, "WAITING")));
            const activatedSlots = await this.db.update(approvalSlots).set({ updatedAt: now, status: "ACTIONABLE", dueAt, version: sql`${approvalSlots.version} + 1` }).where(and(eq(approvalSlots.stageId, next.id), eq(approvalSlots.status, "WAITING"))).returning({ id: approvalSlots.id, reviewerId: approvalSlots.reviewerId });
            activatedStage2 = { stageNumber: next.stageNumber, slots: activatedSlots };
            await this.db.insert(requestOutboxEvents).values({ id: randomUUID(), eventKey: `stage-activated:${next.id}`, eventType: "APPROVAL_STAGE_ACTIVATED", payload: { requestId: state.requestId, cycleId: state.cycleId } });
        }
        if (transition.requestStatus !== "PENDING")
        {
            await this.db.update(approvalCycles).set({ isActive: false }).where(eq(approvalCycles.id, state.cycleId));
            const unfinished = state.slots.filter((item) => item.id !== taskId && ["ACTIONABLE", "WAITING"].includes(item.status));
            if (unfinished.length) await this.db.update(approvalSlots).set({ status: "CANCELLED", version: sql`${approvalSlots.version} + 1` }).where(inArray(approvalSlots.id, unfinished.map((item) => item.id)));
            await this.db.update(approvalStages).set({ status: "CANCELLED" }).where(and(eq(approvalStages.cycleId, state.cycleId), inArray(approvalStages.status, ["ACTIVE", "WAITING"])));
        }
        let workingRevisionId: string | undefined;
        if (body.decision === "RETURN")
        {
            const source = (await this.db.select().from(requestRevisions).where(eq(requestRevisions.id, state.revisionId)))[0]!;
            workingRevisionId = randomUUID();
            await this.db.insert(requestRevisions).values({ ...source, id: workingRevisionId, revisionNumber: source.revisionNumber + 1, submittedAt: null, submittedBy: null });
            const items = await this.db.select().from(requestItems).where(eq(requestItems.revisionId, source.id));
            if (items.length) await this.db.insert(requestItems).values(items.map((item) => ({ ...item, id: randomUUID(), revisionId: workingRevisionId! })));
        }
        await this.db.update(requests).set({ status: transition.requestStatus, workingRevisionId, version: state.requestVersion + 1, updatedAt: now }).where(eq(requests.id, state.requestId));
        await this.db.insert(requestAuditEvents).values({ id: randomUUID(), requestId: state.requestId, actorId, eventType: `DECISION_${body.decision}`, revisionId: state.revisionId, cycleId: state.cycleId, decisionId, occurredAt: now });
        if (transition.requestStatus !== state.context.requestStatus)
        {
            await this.db.insert(requestAuditEvents).values({ id: randomUUID(), requestId: state.requestId, actorId, eventType: `REQUEST_${transition.requestStatus}`, revisionId: state.revisionId, cycleId: state.cycleId, occurredAt: now });
        }
        await this.db.insert(requestOutboxEvents).values({ id: randomUUID(), eventKey: `decision:${decisionId}`, eventType: `DECISION_${body.decision}`, payload: { requestId: state.requestId, cycleId: state.cycleId } });
        if (activatedStage2 || transition.requestStatus === "APPROVED" || transition.requestStatus === "REJECTED" || transition.requestStatus === "RETURNED")
        {
            const [requestRow] = await this.db.select({ requestNumber: requests.requestNumber, requesterId: requests.requesterId }).from(requests).where(eq(requests.id, state.requestId));
            const requestNumber = requestRow?.requestNumber ?? null;
            const requesterId = requestRow?.requesterId ?? state.context.requesterId;
            const notificationIntents: INotificationIntent[] = [];
            if (activatedStage2)
            {
                for (const slot of activatedStage2.slots)
                {
                    if (slot.reviewerId !== requesterId)
                    {
                        notificationIntents.push(buildTaskAssignedNotification({
                            recipientId: slot.reviewerId,
                            requestId: state.requestId,
                            requestNumber,
                            taskId: slot.id,
                            stageNumber: activatedStage2.stageNumber,
                            cycleId: state.cycleId,
                        }));
                    }
                }
            }
            if (transition.requestStatus === "APPROVED" || transition.requestStatus === "REJECTED" || transition.requestStatus === "RETURNED")
            {
                notificationIntents.push(buildRequestTerminalNotification({
                    recipientId: requesterId,
                    requestId: state.requestId,
                    requestNumber,
                    cycleId: state.cycleId,
                    status: transition.requestStatus,
                }));
            }
            await insertWorkflowNotifications(this.db, notificationIntents, now);
        }
        return decisionResultSchema.parse({ taskId, slotId: taskId, decisionId, decision: body.decision, decidedBy: actorId, decidedAt: now.toISOString(), requestStatus: transition.requestStatus,
            currentStageNumber: transition.currentStageNumber, requestVersion: state.requestVersion + 1, taskVersion: body.expectedVersion + 1 });
    }
    public async BeginBatch(actorId: string, key: string, bodyHash: string): Promise<void>
    {
        await this.db.insert(bulkDecisionBatches).values({ actorId, key, bodyHash }).onConflictDoNothing();
        await this.Batch(actorId, key, bodyHash);
    }
    public async Batch(actorId: string, key: string, hash: string)
    {
        const row = (await this.db.select().from(bulkDecisionBatches).where(and(eq(bulkDecisionBatches.actorId, actorId), eq(bulkDecisionBatches.key, key))).for("update"))[0]!;
        if (row.bodyHash !== hash) throw new ApprovalTaskError("IDEMPOTENCY_CONFLICT");
        return row.results;
    }
    public async CompleteItem(actorId: string, key: string, results: import("@workflow/contracts").BulkDecisionItem[]): Promise<void>
    {
        await this.db.update(bulkDecisionBatches).set({ results }).where(and(eq(bulkDecisionBatches.actorId, actorId), eq(bulkDecisionBatches.key, key)));
    }
    public Attempt<T>(operation: () => Promise<T>): Promise<T>
    {
        return this.db.transaction(() => operation());
    }
    public async Timeline(actor: IActor, requestId: string, query: TimelineQuery)
    {
        // Keep participant scope, count and page stable against a concurrent decision.
        await this.db.select({ id: requests.id }).from(requests).where(eq(requests.id, requestId)).for("share");
        const detail = await new RequestRepository(this.db).Read(requestId);
        if (!detail) throw new ApprovalTaskError("NOT_FOUND");
        const current = RequestAccessPolicy.CanReadCurrentRequest(actor, await new RequestRepository(this.db).AccessContext(detail, actor.account.id));
        const scope = current ? eq(requestAuditEvents.requestId, requestId) : and(eq(requestAuditEvents.requestId, requestId), eq(requestAuditEvents.actorId, actor.account.id), sql`${requestAuditEvents.decisionId} is not null`);
        // Historical access is restricted to the actor's exact handled decision.
        const total = (await this.db.select({ value: count() }).from(requestAuditEvents).where(scope))[0]!.value;
        if (!current && !total) throw new ApprovalTaskError("NOT_FOUND");
        const rows = await this.db.select({ event: requestAuditEvents, actor: { id: users.id, displayName: users.displayName }, decision: approvalDecisions }).from(requestAuditEvents)
            .innerJoin(users, eq(requestAuditEvents.actorId, users.id)).leftJoin(approvalDecisions, eq(requestAuditEvents.decisionId, approvalDecisions.id))
            .where(scope).orderBy(asc(requestAuditEvents.occurredAt), sql`case when ${requestAuditEvents.eventType} in (${"DECISION_APPROVE"}, ${"DECISION_REJECT"}, ${"DECISION_RETURN"}) then 1 when ${requestAuditEvents.eventType} in (${"REQUEST_APPROVED"}, ${"REQUEST_REJECTED"}, ${"REQUEST_RETURNED"}) then 2 else 0 end`, asc(requestAuditEvents.id)).limit(query.pageSize).offset((query.pageNumber - 1) * query.pageSize);
        const items = rows.map(({ event, actor: eventActor, decision }) => auditTimelineItemSchema.parse({ id: event.id, requestId, cycleId: event.cycleId, revisionId: event.revisionId, eventType: event.eventType, actor: eventActor, occurredAt: event.occurredAt.toISOString(), note: decision?.reason ?? event.note ?? null,
            metadata: decision ? { decision: decision.decision, slotId: decision.slotId, ...(decision.actingForId ? { actingForId: decision.actingForId, delegationId: decision.delegationId } : {}) } : {} }));
        const totalPages = Math.ceil(total / query.pageSize);
        return { items, pagination: { currentPage: query.pageNumber, pageSize: query.pageSize, totalPages, totalCount: total, hasPrevious: query.pageNumber > 1, hasNext: query.pageNumber < totalPages } };
    }
}
export class DecisionUnitOfWork implements IDecisionUnitOfWork
{
    constructor(private readonly db: Connection, private readonly now: () => Date = () => new Date())
    {}
    public Run<T>(operation: (repository: IDecisionRepository) => Promise<T>): Promise<T>
    {
        return this.db.transaction((tx) => operation(new DecisionRepository(tx, this.now)));
    }
}
