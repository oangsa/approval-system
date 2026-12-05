import { randomUUID } from "node:crypto";
import { and, asc, eq, gt, isNull, lte, ne, sql } from "drizzle-orm";
import { ApprovalTaskError } from "../../../Domains/Approvals/ApprovalTaskRules";
import type {
    IClaimSlaEventInput,
    ISlaCandidate,
    ISlaLockedSlot,
    ISlaRepository,
    ISlaUnitOfWork,
} from "../../../Domains/Sla/Ports";
import { isSlaEligible } from "../../../Domains/Sla/SlaRules";
import type { Database } from "../Database";
import {
    notifications,
    requestOutboxEvents,
    reviewerDelegations,
    scheduledJobEvents,
    userRoles,
    users,
} from "../schema";
import { lockApprovalSlot } from "./LockApprovalSlot";

type Connection = Database["connection"];
type Transaction = Parameters<Parameters<Connection["transaction"]>[0]>[0];

export class SlaRepository implements ISlaRepository
{
    constructor(private readonly db: Transaction)
    {
    }

    public async LockSlot(slotId: string, now: Date): Promise<ISlaLockedSlot | null>
    {
        let locked: Awaited<ReturnType<typeof lockApprovalSlot>>;
        try
        {
            locked = await lockApprovalSlot(this.db, slotId);
        }
        catch (error)
        {
            if (error instanceof ApprovalTaskError && error.code === "NOT_FOUND")
            {
                return null;
            }
            throw error;
        }

        const { request, cycle, stage, slot } = locked;
        const base: ISlaLockedSlot = {
            requestId: request.id,
            requesterId: request.requesterId,
            requestNumber: request.requestNumber ?? "",
            requestStatus: request.status,
            currentCycleId: request.currentCycleId,
            cycleId: cycle.id,
            cycleIsActive: cycle.isActive,
            stageId: stage.id,
            stageNumber: stage.stageNumber,
            stageStatus: stage.status,
            slotId: slot.id,
            slotStatus: slot.status,
            slotVersion: slot.version,
            reviewerId: slot.reviewerId,
            dueAt: slot.dueAt,
            eligibleReviewerId: null,
            eligibleDelegateIds: [],
            activeAdminIds: [],
        };

        if (!isSlaEligible({
            requestStatus: request.status,
            cycleIsActive: cycle.isActive,
            currentCycleId: request.currentCycleId,
            cycleId: cycle.id,
            stageStatus: stage.status,
            slotStatus: slot.status,
            dueAt: slot.dueAt,
            now,
        }))
        {
            return base;
        }

        if (slot.reviewerId !== request.requesterId)
        {
            const reviewerRows = await this.db
                .select({ id: users.id })
                .from(users)
                .innerJoin(userRoles, and(eq(users.id, userRoles.userId), eq(userRoles.roleCode, "REVIEWER")))
                .where(and(eq(users.id, slot.reviewerId), eq(users.isActive, true)))
                .for("share", { of: users });
            base.eligibleReviewerId = reviewerRows[0]?.id ?? null;
        }

        if (base.eligibleReviewerId)
        {
            const delegateRows = await this.db
                .select({ id: users.id })
                .from(reviewerDelegations)
                .innerJoin(users, eq(users.id, reviewerDelegations.delegateUserId))
                .innerJoin(userRoles, and(eq(users.id, userRoles.userId), eq(userRoles.roleCode, "REVIEWER")))
                .where(and(
                    eq(reviewerDelegations.originalReviewerId, slot.reviewerId),
                    isNull(reviewerDelegations.revokedAt),
                    lte(reviewerDelegations.startsAt, now),
                    gt(reviewerDelegations.endsAt, now),
                    sql`(${reviewerDelegations.taskIds} is null or ${slot.id}::uuid = any(${reviewerDelegations.taskIds}))`,
                    eq(users.isActive, true),
                    ne(users.id, request.requesterId),
                ))
                .orderBy(asc(users.id))
                .for("share", { of: reviewerDelegations });
            base.eligibleDelegateIds = [...new Set(delegateRows.map((row) => row.id))];
        }

        const adminRows = await this.db
            .select({ id: users.id })
            .from(users)
            .innerJoin(userRoles, and(eq(users.id, userRoles.userId), eq(userRoles.roleCode, "ADMINISTRATOR")))
            .where(eq(users.isActive, true))
            .orderBy(asc(users.id))
            .for("share", { of: users });
        base.activeAdminIds = [...new Set(adminRows.map((row) => row.id))];

        return base;
    }

    public async ClaimAndRecordNotification(input: IClaimSlaEventInput): Promise<boolean>
    {
        const claimed = await this.db
            .insert(scheduledJobEvents)
            .values({
                id: randomUUID(),
                logicalEventKey: input.logicalEventKey,
                eventType: input.eventType,
                taskId: input.taskId,
                recipientId: input.recipientId,
                dueAt: input.dueAt,
                processedAt: input.now,
            })
            .onConflictDoNothing({ target: scheduledJobEvents.logicalEventKey })
            .returning({ id: scheduledJobEvents.id });

        if (claimed.length === 0)
        {
            return false;
        }

        await this.db
            .insert(notifications)
            .values({
                id: randomUUID(),
                recipientId: input.recipientId,
                logicalEventKey: input.logicalEventKey,
                kind: input.notification.kind,
                title: input.notification.title,
                message: input.notification.message,
                requestId: input.notification.requestId ?? null,
                taskId: input.notification.taskId,
                createdAt: input.now,
            })
            .onConflictDoNothing({ target: [notifications.recipientId, notifications.logicalEventKey] });

        await this.db
            .insert(requestOutboxEvents)
            .values({
                id: randomUUID(),
                eventKey: input.logicalEventKey,
                eventType: input.eventType,
                payload: { requestId: input.requestId, cycleId: input.cycleId },
                processedAt: input.now,
            })
            .onConflictDoNothing({ target: requestOutboxEvents.eventKey });

        return true;
    }
}

export class SlaUnitOfWork implements ISlaUnitOfWork
{
    constructor(private readonly db: Connection)
    {
    }

    public async SelectOverdueCandidates(now: Date, limit: number): Promise<ISlaCandidate[]>
    {
        const nowIso = now.toISOString();
        const dueIsoSql = sql`to_char(date_trunc('milliseconds', s.due_at) AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')`;

        const rows = await this.db.execute<{ slotId: string; requestId: string }>(sql`
            SELECT s.id AS "slotId", r.id AS "requestId"
            FROM approval_slots s
            JOIN approval_stages g ON g.id = s.stage_id
            JOIN approval_cycles c ON c.id = g.cycle_id
            JOIN requests r ON r.id = c.request_id
            WHERE r.status = 'PENDING'
              AND c.is_active = true
              AND r.current_cycle_id = c.id
              AND g.status = 'ACTIVE'
              AND s.status = 'ACTIONABLE'
              AND s.due_at IS NOT NULL
              AND s.due_at <= ${nowIso}::timestamptz
              AND (
                  EXISTS (
                      SELECT 1
                      FROM users u
                      JOIN user_roles ur ON ur.user_id = u.id AND ur.role_code = 'REVIEWER'
                      WHERE u.id = s.reviewer_id
                        AND u.is_active = true
                        AND u.id <> r.requester_id
                        AND NOT EXISTS (
                            SELECT 1
                            FROM scheduled_job_events sje
                            WHERE sje.logical_event_key = (
                                'sla-reminder:' || s.id::text || ':' || ${dueIsoSql} || ':v' || s.version::text || ':' || u.id::text
                            )
                        )
                  )
                  OR EXISTS (
                      SELECT 1
                      FROM reviewer_delegations d
                      JOIN users original_reviewer ON original_reviewer.id = d.original_reviewer_id AND original_reviewer.is_active = true
                      JOIN user_roles original_role ON original_role.user_id = original_reviewer.id AND original_role.role_code = 'REVIEWER'
                      JOIN users du ON du.id = d.delegate_user_id
                      JOIN user_roles dur ON dur.user_id = du.id AND dur.role_code = 'REVIEWER'
                      WHERE d.original_reviewer_id = s.reviewer_id
                        AND original_reviewer.id <> r.requester_id
                        AND d.revoked_at IS NULL
                        AND d.starts_at <= ${nowIso}::timestamptz
                        AND d.ends_at > ${nowIso}::timestamptz
                        AND (d.task_ids IS NULL OR s.id = ANY(d.task_ids))
                        AND du.is_active = true
                        AND du.id <> r.requester_id
                        AND NOT EXISTS (
                            SELECT 1
                            FROM scheduled_job_events sje
                            WHERE sje.logical_event_key = (
                                'sla-reminder:' || s.id::text || ':' || ${dueIsoSql} || ':v' || s.version::text || ':' || du.id::text
                            )
                        )
                  )
                  OR EXISTS (
                      SELECT 1
                      FROM users au
                      JOIN user_roles aur ON aur.user_id = au.id AND aur.role_code = 'ADMINISTRATOR'
                      WHERE au.is_active = true
                        AND NOT EXISTS (
                            SELECT 1
                            FROM scheduled_job_events sje
                            WHERE sje.logical_event_key = (
                                'sla-escalated:' || s.id::text || ':' || ${dueIsoSql} || ':' || au.id::text
                            )
                        )
                  )
              )
            ORDER BY s.due_at ASC, s.id ASC
            LIMIT ${limit}
        `);

        return rows.map((row) => ({ slotId: row.slotId, requestId: row.requestId }));
    }

    public Run<T>(operation: (repository: ISlaRepository) => Promise<T>): Promise<T>
    {
        return this.db.transaction((transaction) => operation(new SlaRepository(transaction)));
    }
}
