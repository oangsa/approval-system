import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { afterAll, expect, test } from "vitest";
import { eq, sql } from "drizzle-orm";
import { businessDueAt } from "../../src/Domains/Sla/BusinessClock";
import {
    approvalCycles,
    approvalPolicyVersions,
    approvalSlots,
    approvalStages,
    notifications,
    requestRevisions,
    requests,
    requestTypes,
    requestTypeVersions,
    scheduledJobEvents,
    users,
} from "../../src/Infrastructures/Database/schema";
import { seededDefinition } from "../../src/Infrastructures/Database/seedRequests";
import { createTestDatabase } from "../helpers/testDatabase";

const database = createTestDatabase();
afterAll(() => database.Close());

interface IPostgresErrorShape
{
    code?: string;
    message?: string;
    cause?: unknown;
}

function readPostgresErrorCode(error: unknown): string | undefined
{
    if (typeof error !== "object" || error === null)
    {
        return undefined;
    }
    const candidate = error as IPostgresErrorShape;
    if (typeof candidate.code === "string")
    {
        return candidate.code;
    }
    if (typeof candidate.cause === "object" && candidate.cause !== null)
    {
        return (candidate.cause as IPostgresErrorShape).code;
    }
    return undefined;
}

async function expectSqlState(operation: () => Promise<unknown>, expectedCode: string): Promise<void>
{
    let caught: unknown;
    try
    {
        await operation();
    }
    catch (error)
    {
        caught = error;
    }
    expect(caught).toBeDefined();
    expect(readPostgresErrorCode(caught)).toBe(expectedCode);
}

test("MIG-01 SQL bangkok_business_due_at matches TypeScript businessDueAt across edge cases", async () =>
{
    const cases: Array<[string, number]> = [
        ["2026-11-02T09:00:00.000+07:00", 480],
        ["2026-11-02T16:00:00.000+07:00", 120],
        ["2026-11-06T16:00:00.000+07:00", 120],
        ["2026-11-07T12:00:00.000+07:00", 60],
        ["2026-11-08T14:30:00.000+07:00", 60],
        ["2026-11-03T08:00:00.000+07:00", 60],
        ["2026-11-06T17:00:00.000+07:00", 60],
        ["2026-11-02T10:15:30.250+07:00", 45],
        ["2026-11-02T16:30:45.500+07:00", 60],
        ["2026-11-02T09:00:00.000+07:00", 2400],
        ["2026-11-02T09:00:00.000+07:00", 2401],
        ["2026-11-02T09:00:00.000+07:00", 525600],
        ["2026-11-02T12:00:00.000+07:00", 0],
    ];

    for (const [startIso, minutes] of cases)
    {
        const start = new Date(startIso);
        const rows = await database.connection.execute<{ dueAt: string | null }>(
            sql`SELECT public.bangkok_business_due_at(${start.toISOString()}::timestamptz, ${minutes}) AS "dueAt"`,
        );
        const expected = businessDueAt(start, minutes);
        expect(rows[0]?.dueAt).not.toBeNull();
        expect(new Date(rows[0]!.dueAt!).getTime()).toBe(expected.getTime());
    }

    const nullRows = await database.connection.execute<{ dueAt: string | null }>(
        sql`SELECT public.bangkok_business_due_at(NULL::timestamptz, 480) AS "dueAt"`,
    );
    expect(nullRows[0]?.dueAt).toBeNull();
});

test("MIG-01 immutability triggers and unique deduplication constraints protect notifications and scheduled_job_events", async () =>
{
    await expect(database.connection.transaction(async (tx) =>
    {
        const userId = randomUUID();
        const typeId = randomUUID();
        const versionId = randomUUID();
        const policyId = randomUUID();
        const requestId = randomUUID();
        const revisionId = randomUUID();
        const cycleId = randomUUID();
        const stageId = randomUUID();
        const slotId = randomUUID();

        await tx.insert(users).values({
            id: userId,
            email: `${userId}@example.test`,
            displayName: "Migration User",
            passwordHash: "not-for-login",
        });
        await tx.insert(requestTypes).values({ id: typeId, code: `NM_${typeId.slice(0, 8)}` });
        await tx.insert(requestTypeVersions).values({
            id: versionId,
            typeId,
            versionNumber: 1,
            definition: { ...seededDefinition, id: typeId, versionId, code: `NM_${typeId.slice(0, 8)}` },
        });
        await tx.insert(approvalPolicyVersions).values({
            id: policyId,
            typeId,
            code: policyId,
            versionNumber: 1,
            priority: 1,
            stages: [{ stageNumber: 1, reviewerAssignmentKeys: ["review"], slaBusinessMinutes: 480 }],
        });
        await tx.insert(requests).values({
            id: requestId,
            requesterId: userId,
            typeId,
            title: "Migration Request",
            justification: "Check triggers",
            priority: "MEDIUM",
            status: "PENDING",
        });
        await tx.insert(requestRevisions).values({
            id: revisionId,
            requestId,
            typeId,
            formDefinitionVersionId: versionId,
            revisionNumber: 1,
            fields: { category: "OPERATIONS" },
        });
        await tx.insert(approvalCycles).values({
            id: cycleId,
            requestId,
            revisionId,
            policyVersionId: policyId,
            snapshot: {},
            isActive: true,
        });
        await tx.insert(approvalStages).values({
            id: stageId,
            cycleId,
            stageNumber: 1,
            status: "ACTIVE",
            slaBusinessMinutes: 480,
            activatedAt: new Date("2026-11-02T09:00:00.000+07:00"),
        });
        await tx.insert(approvalSlots).values({
            id: slotId,
            stageId,
            reviewerId: userId,
            assignmentKey: "review",
            status: "ACTIONABLE",
            dueAt: new Date("2026-11-02T17:00:00.000+07:00"),
        });

        const notificationId = randomUUID();
        const eventKey = `mig-key:${notificationId}`;
        await tx.insert(notifications).values({
            id: notificationId,
            recipientId: userId,
            logicalEventKey: eventKey,
            kind: "TASK_ASSIGNED",
            title: "Initial title",
            message: "Initial message",
            requestId,
            taskId: slotId,
        });

        await expectSqlState(
            () => tx.transaction((nested) => nested.insert(notifications).values({
                id: randomUUID(),
                recipientId: userId,
                logicalEventKey: eventKey,
                kind: "TASK_ASSIGNED",
                title: "Duplicate",
                message: "Duplicate",
            })),
            "23505",
        );

        await tx.insert(notifications).values({
            id: randomUUID(),
            recipientId: userId,
            logicalEventKey: eventKey,
            kind: "TASK_ASSIGNED",
            title: "Ignored duplicate",
            message: "Ignored duplicate",
        }).onConflictDoNothing({ target: [notifications.recipientId, notifications.logicalEventKey] });

        const allNotifications = await tx.select().from(notifications).where(eq(notifications.recipientId, userId));
        expect(allNotifications).toHaveLength(1);

        await expectSqlState(
            () => tx.transaction((nested) => nested.update(notifications).set({ title: "Tampered" }).where(eq(notifications.id, notificationId))),
            "23514",
        );
        await expectSqlState(
            () => tx.transaction((nested) => nested.delete(notifications).where(eq(notifications.id, notificationId))),
            "23514",
        );

        const readAt = new Date("2026-11-02T10:00:00.000Z");
        await tx.update(notifications).set({ readAt }).where(eq(notifications.id, notificationId));

        // Idempotent COALESCE update preserves original readAt.
        await tx.execute(sql`
            UPDATE public.notifications
            SET read_at = COALESCE(read_at, ${new Date("2026-11-02T11:00:00.000Z").toISOString()}::timestamptz)
            WHERE id = ${notificationId}
        `);
        const afterCoalesce = await tx.select().from(notifications).where(eq(notifications.id, notificationId));
        expect(afterCoalesce[0]?.readAt?.toISOString()).toBe(readAt.toISOString());

        await expectSqlState(
            () => tx.transaction((nested) => nested.update(notifications).set({ readAt: new Date("2026-11-02T11:00:00.000Z") }).where(eq(notifications.id, notificationId))),
            "23514",
        );

        const jobId = randomUUID();
        const jobKey = `sla-mig:${jobId}`;
        await tx.insert(scheduledJobEvents).values({
            id: jobId,
            logicalEventKey: jobKey,
            eventType: "TASK_OVERDUE_REMINDER",
            taskId: slotId,
            recipientId: userId,
            dueAt: new Date("2026-11-02T17:00:00.000+07:00"),
        });

        await expectSqlState(
            () => tx.transaction((nested) => nested.insert(scheduledJobEvents).values({
                id: randomUUID(),
                logicalEventKey: jobKey,
                eventType: "TASK_OVERDUE_REMINDER",
                taskId: slotId,
                recipientId: userId,
                dueAt: new Date("2026-11-02T17:00:00.000+07:00"),
            })),
            "23505",
        );

        await expectSqlState(
            () => tx.transaction((nested) => nested.update(scheduledJobEvents).set({ processedAt: new Date() }).where(eq(scheduledJobEvents.id, jobId))),
            "23514",
        );
        await expectSqlState(
            () => tx.transaction((nested) => nested.delete(scheduledJobEvents).where(eq(scheduledJobEvents.id, jobId))),
            "23514",
        );

        throw new Error("rollback-notification-migration-triggers");
    })).rejects.toThrow("rollback-notification-migration-triggers");
});

test("MIG-02 backfill populates NULL due_at only for active ACTIONABLE slots with activated_at", async () =>
{
    const migration = readFileSync(
        new URL("../../src/Infrastructures/Database/migrations/0021_notifications-immutability-and-sla-backfill.sql", import.meta.url),
        "utf8",
    );
    const backfillBlock = migration.slice(migration.indexOf("DO $$"));
    expect(backfillBlock).toContain("UPDATE public.approval_slots");

    await expect(database.connection.transaction(async (tx) =>
    {
        const ownerId = randomUUID();
        const reviewerId = randomUUID();
        const typeId = randomUUID();
        const versionId = randomUUID();
        const policyId = randomUUID();

        await tx.insert(users).values([ownerId, reviewerId].map((id) => ({
            id,
            email: `${id}@example.test`,
            displayName: "Backfill User",
            passwordHash: "not-for-login",
        })));
        await tx.insert(requestTypes).values({ id: typeId, code: `BF_${typeId.slice(0, 8)}` });
        await tx.insert(requestTypeVersions).values({
            id: versionId,
            typeId,
            versionNumber: 1,
            definition: { ...seededDefinition, id: typeId, versionId, code: `BF_${typeId.slice(0, 8)}` },
        });
        await tx.insert(approvalPolicyVersions).values({
            id: policyId,
            typeId,
            code: policyId,
            versionNumber: 1,
            priority: 1,
            stages: [{ stageNumber: 1, reviewerAssignmentKeys: ["review"], slaBusinessMinutes: 480 }],
        });

        const activatedAt = new Date("2026-11-06T16:00:00.000+07:00");
        const existingDueAt = new Date("2026-11-10T12:00:00.000+07:00");

        // 1. Active PENDING request with stage 1 ACTIVE (backfill target + existing due_at + stage 2 WAITING)
        const pendingReqId = randomUUID();
        const pendingRevId = randomUUID();
        const pendingCycleId = randomUUID();
        const pendingStage1Id = randomUUID();
        const pendingStage2Id = randomUUID();
        const backfillSlotId = randomUUID();
        const preservedSlotId = randomUUID();
        const waitingSlotId = randomUUID();

        await tx.insert(requests).values({
            id: pendingReqId,
            requesterId: ownerId,
            typeId,
            title: "Pending Backfill",
            justification: "Backfill test",
            priority: "MEDIUM",
            status: "PENDING",
        });
        await tx.insert(requestRevisions).values({
            id: pendingRevId,
            requestId: pendingReqId,
            typeId,
            formDefinitionVersionId: versionId,
            revisionNumber: 1,
            fields: { category: "OPERATIONS" },
        });
        await tx.insert(approvalCycles).values({
            id: pendingCycleId,
            requestId: pendingReqId,
            revisionId: pendingRevId,
            policyVersionId: policyId,
            snapshot: {},
            isActive: true,
        });
        await tx.insert(approvalStages).values([
            { id: pendingStage1Id, cycleId: pendingCycleId, stageNumber: 1, status: "ACTIVE", slaBusinessMinutes: 120, activatedAt },
            { id: pendingStage2Id, cycleId: pendingCycleId, stageNumber: 2, status: "WAITING", slaBusinessMinutes: 480, activatedAt: null },
        ]);
        await tx.insert(approvalSlots).values([
            { id: backfillSlotId, stageId: pendingStage1Id, reviewerId, assignmentKey: "a", status: "ACTIONABLE", dueAt: null },
            { id: preservedSlotId, stageId: pendingStage1Id, reviewerId, assignmentKey: "b", status: "ACTIONABLE", dueAt: existingDueAt },
            { id: waitingSlotId, stageId: pendingStage2Id, reviewerId, assignmentKey: "c", status: "WAITING", dueAt: null },
        ]);

        // 2. Active PENDING request with legacy stage activated_at IS NULL (must remain NULL)
        const nullActReqId = randomUUID();
        const nullActRevId = randomUUID();
        const nullActCycleId = randomUUID();
        const nullActStageId = randomUUID();
        const nullActSlotId = randomUUID();

        await tx.insert(requests).values({
            id: nullActReqId,
            requesterId: ownerId,
            typeId,
            title: "Null Activated",
            justification: "Legacy stage",
            priority: "MEDIUM",
            status: "PENDING",
        });
        await tx.insert(requestRevisions).values({
            id: nullActRevId,
            requestId: nullActReqId,
            typeId,
            formDefinitionVersionId: versionId,
            revisionNumber: 1,
            fields: { category: "OPERATIONS" },
        });
        await tx.insert(approvalCycles).values({
            id: nullActCycleId,
            requestId: nullActReqId,
            revisionId: nullActRevId,
            policyVersionId: policyId,
            snapshot: {},
            isActive: true,
        });
        await tx.insert(approvalStages).values({
            id: nullActStageId,
            cycleId: nullActCycleId,
            stageNumber: 1,
            status: "ACTIVE",
            slaBusinessMinutes: 480,
            activatedAt: null,
        });
        await tx.insert(approvalSlots).values({
            id: nullActSlotId,
            stageId: nullActStageId,
            reviewerId,
            assignmentKey: "a",
            status: "ACTIONABLE",
            dueAt: null,
        });

        // 3. Terminal APPROVED request (must remain untouched)
        const doneReqId = randomUUID();
        const doneRevId = randomUUID();
        const doneCycleId = randomUUID();
        const doneStageId = randomUUID();
        const doneSlotId = randomUUID();

        await tx.insert(requests).values({
            id: doneReqId,
            requesterId: ownerId,
            typeId,
            title: "Done Request",
            justification: "Completed",
            priority: "MEDIUM",
            status: "APPROVED",
        });
        await tx.insert(requestRevisions).values({
            id: doneRevId,
            requestId: doneReqId,
            typeId,
            formDefinitionVersionId: versionId,
            revisionNumber: 1,
            fields: { category: "OPERATIONS" },
        });
        await tx.insert(approvalCycles).values({
            id: doneCycleId,
            requestId: doneReqId,
            revisionId: doneRevId,
            policyVersionId: policyId,
            snapshot: {},
            isActive: false,
        });
        await tx.insert(approvalStages).values({
            id: doneStageId,
            cycleId: doneCycleId,
            stageNumber: 1,
            status: "COMPLETED",
            slaBusinessMinutes: 480,
            activatedAt,
        });
        await tx.insert(approvalSlots).values({
            id: doneSlotId,
            stageId: doneStageId,
            reviewerId,
            assignmentKey: "a",
            status: "APPROVED",
            dueAt: null,
        });

        await tx.execute(sql.raw(backfillBlock));

        const readDueAt = async (id: string) =>
            (await tx.select({ dueAt: approvalSlots.dueAt }).from(approvalSlots).where(eq(approvalSlots.id, id)))[0]?.dueAt ?? null;

        expect((await readDueAt(backfillSlotId))?.toISOString()).toBe(businessDueAt(activatedAt, 120).toISOString());
        expect((await readDueAt(preservedSlotId))?.toISOString()).toBe(existingDueAt.toISOString());
        expect(await readDueAt(waitingSlotId)).toBeNull();
        expect(await readDueAt(nullActSlotId)).toBeNull();
        expect(await readDueAt(doneSlotId)).toBeNull();

        throw new Error("rollback-notification-backfill");
    })).rejects.toThrow("rollback-notification-backfill");
});
