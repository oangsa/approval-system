import { randomUUID } from "node:crypto";
import { and, asc, eq, inArray, sql, type SQL } from "drizzle-orm";
import { adminApprovalTaskSummarySchema, approvalTaskSchema, delegationSchema, type DelegationDTO, type AdminApprovalTaskSearch, type CreateDelegation, type DelegationCandidateSearch, type DelegationSearch, type ReassignTask } from "@workflow/contracts";
import { ApprovalTaskError } from "../../../Domains/Approvals/ApprovalTaskRules";
import { delegationDto, type IAssignmentScope, type IDelegationRecord } from "../../../Domains/Assignments/AssignmentRules";
import type { IAssignmentRepository, IAssignmentUnitOfWork, IReassignmentTarget } from "../../../Domains/Assignments/Ports";
import type { IActor } from "../../../Domains/Identity/Identity";
import { buildTaskReassignedNotification } from "../../../Domains/Notifications/NotificationRules";
import type { Database } from "../Database";
import { approvalCycles, approvalDecisions, approvalSlots, approvalStages, assignmentEvents, assignmentIdempotencyRecords, configurationAuditEvents, requestAuditEvents, requests, reviewerDelegations, users, userRoles } from "../schema";
import { lockApprovalSlot } from "./LockApprovalSlot";
import { insertWorkflowNotifications } from "./NotificationEventWriter";
import { RequestRepository } from "./RequestRepository";

type Connection = Database["connection"];
type Transaction = Parameters<Parameters<Connection["transaction"]>[0]>[0];
const escapeLike = (value: string) => value.replace(/[\\%_]/g, "\\$&");
function pagination(pageNumber: number, pageSize: number, totalCount: number)
{
    const totalPages = Math.ceil(totalCount / pageSize);
    return { currentPage: pageNumber, pageSize, totalCount, totalPages, hasPrevious: pageNumber > 1, hasNext: pageNumber < totalPages };
}
export class AssignmentRepository implements IAssignmentRepository
{
    constructor(private readonly db: Transaction, private readonly now: () => Date = () => new Date())
    {}
    public CurrentActor(actor: IActor)
    {
        return new RequestRepository(this.db).CurrentActor(actor);
    }
    public async Eligible(userId: string): Promise<boolean>
    {
        return (await this.db.select({ id: users.id }).from(users).innerJoin(userRoles, and(eq(users.id, userRoles.userId), eq(userRoles.roleCode, "REVIEWER"))).where(and(eq(users.id, userId), eq(users.isActive, true))).for("share", { of: users })).length > 0;
    }
    public async Replay(actorId: string, taskId: string, key: string, hash: string)
    {
        await this.db.execute(sql`select pg_advisory_xact_lock(hashtextextended(${`reassign:${actorId}:${taskId}:${key}`}, 0))`);
        const row = (await this.db.select().from(assignmentIdempotencyRecords).where(and(eq(assignmentIdempotencyRecords.actorId, actorId), eq(assignmentIdempotencyRecords.scope, taskId), eq(assignmentIdempotencyRecords.key, key))))[0];
        if (row && row.bodyHash !== hash) throw new ApprovalTaskError("IDEMPOTENCY_CONFLICT");
        return row ? approvalTaskSchema.parse(row.response) : null;
    }
    public async Lock(taskId: string): Promise<IReassignmentTarget>
    {
        const { request, cycle, slot, stage } = await lockApprovalSlot(this.db, taskId);
        const reviewer = (await this.db.select().from(users).where(eq(users.id, slot.reviewerId)))[0]!;
        return { requesterId: request.requesterId, current: request.status === "PENDING" && cycle.isActive && request.currentCycleId === cycle.id && request.submittedRevisionId === cycle.revisionId,
            decided: (await this.db.select({ id: approvalDecisions.id }).from(approvalDecisions).where(eq(approvalDecisions.slotId, taskId))).length > 0,
            task: approvalTaskSchema.parse({ id: slot.id, slotId: slot.id, requestId: request.id, cycleId: cycle.id, revisionId: cycle.revisionId, stageNumber: stage.stageNumber, assignedReviewer: { id: reviewer.id, displayName: reviewer.displayName }, status: slot.status, dueAt: slot.dueAt?.toISOString() ?? null, version: slot.version, canCurrentUserDecide: false }) };
    }
    public async Reassign(actorId: string, target: IReassignmentTarget, body: ReassignTask, key: string, hash: string)
    {
        const task = target.task;
        const duplicate = await this.db.select({ id: approvalSlots.id }).from(approvalSlots).where(sql`${approvalSlots.id} <> ${task.id} and ${approvalSlots.reviewerId} = ${body.reviewerId} and ${approvalSlots.stageId} = (select stage_id from approval_slots where id = ${task.id}) and ${approvalSlots.assignmentKey} = (select assignment_key from approval_slots where id = ${task.id})`);
        if (duplicate.length) throw new ApprovalTaskError("ASSIGNMENT_NOT_ELIGIBLE");
        const now = this.now();
        await this.db.update(approvalSlots).set({ reviewerId: body.reviewerId, version: task.version + 1, updatedAt: now }).where(eq(approvalSlots.id, task.id));
        await this.db.insert(assignmentEvents).values({ id: randomUUID(), slotId: task.id, oldReviewerId: task.assignedReviewer.id, newReviewerId: body.reviewerId, actorId, reason: body.reason, version: task.version + 1, occurredAt: now });
        await this.db.insert(requestAuditEvents).values({ id: randomUUID(), requestId: task.requestId, revisionId: task.revisionId, cycleId: task.cycleId, actorId, eventType: "REVIEWER_REASSIGNED", note: body.reason, occurredAt: now });
        if (task.status === "ACTIONABLE")
        {
            const [requestRow] = await this.db.select({ requestNumber: requests.requestNumber }).from(requests).where(eq(requests.id, task.requestId));
            await insertWorkflowNotifications(
                this.db,
                [
                    buildTaskReassignedNotification({
                        recipientId: body.reviewerId,
                        requestId: task.requestId,
                        requestNumber: requestRow?.requestNumber ?? null,
                        taskId: task.id,
                        stageNumber: task.stageNumber,
                        newVersion: task.version + 1,
                    }),
                ],
                now,
            );
        }
        const reviewer = (await this.db.select({ id: users.id, displayName: users.displayName }).from(users).where(eq(users.id, body.reviewerId)))[0]!;
        const result = { ...task, assignedReviewer: reviewer, version: task.version + 1, canCurrentUserDecide: actorId === reviewer.id && task.status === "ACTIONABLE" };
        await this.db.insert(assignmentIdempotencyRecords).values({ actorId, scope: task.id, key, bodyHash: hash, response: result });
        return result;
    }
    public async OwnScope(actorId: string, ids?: string[]): Promise<IAssignmentScope[]>
    {
        const predicates = and(eq(approvalSlots.reviewerId, actorId), inArray(approvalSlots.status, ["WAITING", "ACTIONABLE"]), eq(requests.status, "PENDING"), eq(approvalCycles.isActive, true), eq(requests.currentCycleId, approvalCycles.id), eq(requests.submittedRevisionId, approvalCycles.revisionId), ids ? inArray(approvalSlots.id, ids) : undefined);
        const rows = () => this.db.select({ id: approvalSlots.id, reviewerId: approvalSlots.reviewerId, requesterId: requests.requesterId, requestId: requests.id }).from(approvalSlots)
            .innerJoin(approvalStages, eq(approvalSlots.stageId, approvalStages.id)).innerJoin(approvalCycles, eq(approvalStages.cycleId, approvalCycles.id)).innerJoin(requests, eq(approvalCycles.requestId, requests.id))
            .where(predicates).orderBy(asc(requests.id), asc(approvalSlots.id));
        const discovered = await rows();
        const requestIds = [...new Set(discovered.map((row) => row.requestId))];
        if (requestIds.length) await this.db.select({ id: requests.id }).from(requests).where(inArray(requests.id, requestIds)).orderBy(asc(requests.id)).for("share");
        // Re-read after lock waits rather than trusting the discovery statement's snapshot.
        return rows();
    }
    public async Candidates(actorId: string, query: DelegationCandidateSearch, slots: IAssignmentScope[])
    {
        const predicate = sql`u.is_active and u.id <> ${actorId} and exists(select 1 from user_roles r where r.user_id=u.id and r.role_code='REVIEWER')
            ${slots.length ? sql`and u.id not in (${sql.join([...new Set(slots.map((slot) => slot.requesterId))].map((id) => sql`${id}::uuid`), sql`, `)})` : sql``}
            ${query.searchTerm ? sql`and u.display_name ilike ${`%${escapeLike(query.searchTerm.value)}%`}` : sql``}`;
        const rows = await this.db.execute<{ id: string | null; displayName: string | null; total: number }>(sql`with scoped as (select u.id, u.display_name as "displayName" from users u where ${predicate}), total as(select count(*)::integer as total from scoped), page as(select * from scoped order by "displayName" ${query.orderBy.endsWith("desc") ? sql`desc` : sql`asc`}, id limit ${query.pageSize} offset ${(query.pageNumber - 1) * query.pageSize}) select page.*,total.total from total left join page on true order by "displayName" ${query.orderBy.endsWith("desc") ? sql`desc` : sql`asc`}, id`);
        return { items: rows.filter((row) => row.id !== null).map((row) => ({ id: row.id!, displayName: row.displayName! })), pagination: pagination(query.pageNumber, query.pageSize, rows[0]!.total) };
    }
    public async ReplayDelegation(actorId: string, key: string, hash: string)
    {
        const scope = "POST /api/v1/delegations";
        await this.db.execute(sql`select pg_advisory_xact_lock(hashtextextended(${`${scope}:${actorId}:${key}`}, 0))`);
        const row = (await this.db.select().from(assignmentIdempotencyRecords).where(and(eq(assignmentIdempotencyRecords.actorId, actorId), eq(assignmentIdempotencyRecords.scope, scope), eq(assignmentIdempotencyRecords.key, key))))[0];
        if (row && row.bodyHash !== hash) throw new ApprovalTaskError("IDEMPOTENCY_CONFLICT");
        return row ? delegationSchema.parse(row.response) : null;
    }
    public async Create(record: IDelegationRecord, body: CreateDelegation, key: string, hash: string, response: DelegationDTO): Promise<void>
    {
        await this.db.insert(reviewerDelegations).values(record);
        await this.db.insert(configurationAuditEvents).values({ id: randomUUID(), actorId: record.originalReviewerId, resourceId: record.id, action: "DELEGATION_CREATED", before: null, after: { ...body } });
        await this.db.insert(assignmentIdempotencyRecords).values({ actorId: record.originalReviewerId, scope: "POST /api/v1/delegations", key, bodyHash: hash, response });
    }
    public async Delegation(id: string)
    {
        return (await this.db.select().from(reviewerDelegations).where(eq(reviewerDelegations.id, id)).for("update"))[0] ?? null;
    }
    public async Revoke(record: IDelegationRecord, actorId: string, now: Date)
    {
        const updated = { ...record, revokedAt: now, version: record.version + 1 };
        await this.db.update(reviewerDelegations).set({ revokedAt: now, version: updated.version }).where(eq(reviewerDelegations.id, record.id));
        await this.db.insert(configurationAuditEvents).values({ id: randomUUID(), actorId, resourceId: record.id, action: "DELEGATION_REVOKED", before: delegationDto(record, now), after: delegationDto(updated, now) });
        return updated;
    }
    public async Search(actorId: string, query: DelegationSearch)
    {
        const clauses: SQL[] = [sql`(d.original_reviewer_id = ${actorId} or d.delegate_user_id = ${actorId})`];
        for (const filter of query.search)
        {
            const field = sql.identifier(filter.name);
            if (filter.name === "status") clauses.push(sql`${field} = ${filter.value}`);
            else clauses.push(filter.condition === "GREATEROREQUAL" ? sql`${field} >= ${filter.value}::timestamptz` : sql`${field} <= ${filter.value}::timestamptz`);
        }
        const [field, direction] = query.orderBy.split(" ");
        const rows = await this.db.execute<{ data: IDelegationRecord | null; total: number }>(sql`with scoped as (
            select d.*,d.starts_at as "startsAt",d.ends_at as "endsAt",case when revoked_at is not null then 'REVOKED' when statement_timestamp()<starts_at then 'SCHEDULED' when statement_timestamp()>=ends_at then 'EXPIRED' else 'ACTIVE' end as status from reviewer_delegations d
            where d.original_reviewer_id = ${actorId} or d.delegate_user_id = ${actorId}), filtered as(select * from scoped d where ${sql.join(clauses, sql` and `)}), total as(select count(*)::integer as total from filtered), page as(select * from filtered order by ${sql.identifier(field!)} ${direction === "desc" ? sql`desc` : sql`asc`},id limit ${query.pageSize} offset ${(query.pageNumber - 1) * query.pageSize})
            select case when page.id is null then null else jsonb_build_object('id',id,'originalReviewerId',original_reviewer_id,'delegateUserId',delegate_user_id,'startsAt',starts_at,'endsAt',ends_at,'taskIds',task_ids,'revokedAt',revoked_at,'version',version) end as data,total.total from total left join page on true order by ${sql.identifier(field!)} ${direction === "desc" ? sql`desc` : sql`asc`},id`);
        const items = rows.flatMap(({ data }) => data ? [delegationDto({ ...data, startsAt: new Date(data.startsAt), endsAt: new Date(data.endsAt), revokedAt: data.revokedAt ? new Date(data.revokedAt) : null })] : []);
        return { items, pagination: pagination(query.pageNumber, query.pageSize, rows[0]!.total) };
    }
    public async AdminSearch(query: AdminApprovalTaskSearch)
    {
        const clauses: SQL[] = [];
        if (!query.search.length) clauses.push(sql`status='ACTIONABLE' and overdue`);
        for (const filter of query.search)
        {
            const column = sql.identifier(filter.name);
            if (filter.condition === "ISNULL") clauses.push(sql`${column} is null`);
            else if (filter.condition === "ISNOTNULL") clauses.push(sql`${column} is not null`);
            else if ("value" in filter)
            {
                if (filter.condition === "EQUAL") clauses.push(sql`${column} = ${filter.value}`);
                else if (filter.condition === "NOTEQUAL") clauses.push(sql`${column} <> ${filter.value}`);
                else if (filter.condition === "CONTAINS" || filter.condition === "STARTWITH") clauses.push(sql`${column} ilike ${`${filter.condition === "CONTAINS" ? "%" : ""}${escapeLike(String(filter.value))}%`}`);
                else if (filter.condition === "GREATER") clauses.push(sql`${column} > ${filter.value}::timestamptz`);
                else if (filter.condition === "LESSER") clauses.push(sql`${column} < ${filter.value}::timestamptz`);
                else if (filter.condition === "GREATEROREQUAL") clauses.push(sql`${column} >= ${filter.value}::timestamptz`);
                else if (filter.condition === "LESSEROREQUAL") clauses.push(sql`${column} <= ${filter.value}::timestamptz`);
            }
        }
        if (query.searchTerm) clauses.push(sql`"requestNumber" ilike ${`%${escapeLike(query.searchTerm.value)}%`}`);
        const [field, direction] = query.orderBy.split(" ");
        const now = this.now();
        const rows = await this.db.execute<{ data: { dueAt: string | null; createdAt: string; updatedAt: string } | null; total: number }>(sql`with scoped as (
            select s.id,r.id as "requestId",r.request_number as "requestNumber",g.stage_number as "stageNumber",s.status,s.reviewer_id as "assignedReviewerId",jsonb_build_object('id',u.id,'displayName',u.display_name) as "assignedReviewer",s.due_at as "dueAt",(s.status='ACTIONABLE' and s.due_at is not null and ${now.toISOString()}::timestamptz >= s.due_at) as overdue,s.version,s.created_at as "createdAt",s.updated_at as "updatedAt"
            from approval_slots s join approval_stages g on s.stage_id=g.id join approval_cycles c on g.cycle_id=c.id join requests r on c.request_id=r.id join users u on u.id=s.reviewer_id
            where r.status='PENDING' and c.is_active and r.current_cycle_id=c.id and r.submitted_revision_id=c.revision_id and s.status in ('WAITING','ACTIONABLE')),
            filtered as(select * from scoped where ${clauses.length ? sql.join(clauses, sql` and `) : sql`true`}), total as(select count(*)::integer as total from filtered),
            page as(select * from filtered order by ${sql.identifier(field!)} ${direction === "desc" ? sql`desc` : sql`asc`} nulls last,id limit ${query.pageSize} offset ${(query.pageNumber - 1) * query.pageSize})
            select case when page.id is null then null else to_jsonb(page)-'assignedReviewerId' end as data,total.total from total left join page on true order by ${sql.identifier(field!)} ${direction === "desc" ? sql`desc` : sql`asc`} nulls last,id`);
        const items = rows.flatMap(({ data }) => data ? [adminApprovalTaskSummarySchema.parse({ ...data, dueAt: data.dueAt ? new Date(data.dueAt).toISOString() : null, createdAt: new Date(data.createdAt).toISOString(), updatedAt: new Date(data.updatedAt).toISOString() })] : []);
        return { items, pagination: pagination(query.pageNumber, query.pageSize, rows[0]!.total) };
    }
}
export class AssignmentUnitOfWork implements IAssignmentUnitOfWork
{
    constructor(private readonly db: Connection, private readonly now: () => Date = () => new Date())
    {}
    public Run<T>(operation: (repository: IAssignmentRepository) => Promise<T>): Promise<T>
    {
        return this.db.transaction((transaction) => operation(new AssignmentRepository(transaction, this.now)));
    }
}
