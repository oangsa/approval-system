import { randomUUID } from "node:crypto";
import { afterAll, expect, test } from "vitest";
import { and, eq, inArray } from "drizzle-orm";
import { AssignmentService } from "../../src/Applications/Assignments/AssignmentService";
import { DecisionService } from "../../src/Applications/Approvals/DecisionService";
import { NotificationService } from "../../src/Applications/Notifications/NotificationService";
import { SlaService } from "../../src/Applications/Sla/SlaService";
import { AssignmentUnitOfWork } from "../../src/Infrastructures/Database/Repositories/AssignmentRepository";
import { DecisionUnitOfWork } from "../../src/Infrastructures/Database/Repositories/DecisionRepository";
import { NotificationUnitOfWork } from "../../src/Infrastructures/Database/Repositories/NotificationRepository";
import { SlaRepository, SlaUnitOfWork } from "../../src/Infrastructures/Database/Repositories/SlaRepository";
import type { ISlaUnitOfWork } from "../../src/Domains/Sla/Ports";
import {
    approvalSlots,
    notifications,
    requestOutboxEvents,
    requests,
    reviewerDelegations,
    scheduledJobEvents,
    userRoles,
    users,
} from "../../src/Infrastructures/Database/schema";
import { managementActor, managementFixture } from "../helpers/reviewerManagementFixture";
import { createTestDatabase } from "../helpers/testDatabase";

const database = createTestDatabase();
const db = database.connection;
const assignments = new AssignmentService(new AssignmentUnitOfWork(db));
const decisions = new DecisionService(new DecisionUnitOfWork(db));
const notificationService = new NotificationService(new NotificationUnitOfWork(db));

afterAll(() => database.Close());


async function drainBacklog(sla: SlaService): Promise<void>
{
    for (let attempt = 0; attempt < 100; attempt++)
    {
        if ((await sla.ProcessDue(500)).processedCount === 0) return;
    }
    throw new Error("SLA backlog did not drain after 100 batches");
}

test("FT-048 / OPS-03 / OPS-04: overdue reminders, active vs expired/revoked delegates, safe admin escalation, and reassignment preservation", async () =>
{
    const baseNow = new Date("2026-05-04T06:00:00.000Z");
    const pastDueAt = new Date("2020-01-01T09:00:00.000Z");
    const item = await managementFixture(db, { twoStage: true });
    const expiredDelegate = await managementActor(db, "Expired delegate", ["REVIEWER"]);
    const revokedDelegate = await managementActor(db, "Revoked delegate", ["REVIEWER"]);
    const disabledAdmin = await managementActor(db, "Disabled admin", ["ADMINISTRATOR"]);
    await db.update(users).set({ isActive: false }).where(eq(users.id, disabledAdmin.id));

    const submitted = await item.submit();
    const stage1Slot = submitted.currentApprovers.find((slot) => slot.stageNumber === 1)!;
    const stage2Slot = submitted.currentApprovers.find((slot) => slot.stageNumber === 2)!;

    const sla = new SlaService(new SlaUnitOfWork(db), () => baseNow);
    await drainBacklog(sla);
    try
    {
    await db.update(approvalSlots).set({ dueAt: pastDueAt }).where(eq(approvalSlots.id, stage1Slot.slotId));

    // Historical SLA fixtures bypass real-clock grant validation; creation and revocation are tested elsewhere.
    await db.insert(reviewerDelegations).values({
        id: randomUUID(),
        originalReviewerId: item.original.id,
        delegateUserId: item.delegate.id,
        startsAt: new Date(baseNow.getTime() - 60_000),
        endsAt: new Date(baseNow.getTime() + 3_600_000),
        taskIds: [stage1Slot.slotId],
        revokedAt: null,
        version: 0,
    });

    // Expired delegation
    await db.insert(reviewerDelegations).values({
        id: randomUUID(),
        originalReviewerId: item.original.id,
        delegateUserId: expiredDelegate.id,
        startsAt: new Date(baseNow.getTime() - 120_000),
        endsAt: new Date(baseNow.getTime() - 60_000),
        taskIds: [stage1Slot.slotId],
    });

    // Revoked delegation
    await db.insert(reviewerDelegations).values({
        id: randomUUID(),
        originalReviewerId: item.original.id,
        delegateUserId: revokedDelegate.id,
        startsAt: new Date(baseNow.getTime() - 60_000),
        endsAt: new Date(baseNow.getTime() + 3_600_000),
        taskIds: [stage1Slot.slotId],
        revokedAt: baseNow,
        version: 1,
    });

    const firstRun = await sla.ProcessDue(100);
    expect(firstRun.processedCount).toBeGreaterThanOrEqual(1);
    expect(firstRun.reminderCount).toBeGreaterThanOrEqual(2);
    expect(firstRun.escalationCount).toBeGreaterThanOrEqual(1);

    const slotEvents = await db
        .select()
        .from(scheduledJobEvents)
        .where(eq(scheduledJobEvents.taskId, stage1Slot.slotId));
    const reminderEvents = slotEvents.filter((event) => event.eventType === "TASK_OVERDUE_REMINDER");
    const escalationEvents = slotEvents.filter((event) => event.eventType === "TASK_ESCALATED");

    expect(reminderEvents.map((event) => event.recipientId).sort()).toEqual([item.delegate.id, item.original.id].sort());
    expect(escalationEvents.some((event) => event.recipientId === item.admin.id)).toBe(true);
    expect(escalationEvents.some((event) => event.recipientId === disabledAdmin.id)).toBe(false);

    // Stage-2 WAITING slot never receives reminders or escalations
    expect(await db.select().from(scheduledJobEvents).where(eq(scheduledJobEvents.taskId, stage2Slot.slotId))).toHaveLength(0);

    // Verify safe admin escalation payload via NotificationService DTO and DB rows
    const adminInbox = await notificationService.Search(item.admin.actor, {
        pageNumber: 1,
        pageSize: 20,
        search: [{ name: "kind", condition: "EQUAL", value: "TASK_ESCALATED" }],
        orderBy: "createdAt desc",
    });
    const adminNotice = adminInbox.items.find((entry) => entry.taskId === stage1Slot.slotId);
    expect(adminNotice).toBeDefined();
    expect(adminNotice!.requestId).toBeUndefined();
    expect("requestId" in adminNotice!).toBe(false);
    expect(adminNotice!.title).toContain(submitted.requestNumber!);
    expect(adminNotice!.title).not.toContain("Confidential routing test");
    expect(adminNotice!.message).not.toContain("Confidential routing test");
    expect(adminNotice!.message).not.toContain("Private justification");

    // Verify reminder notifications for original reviewer and active delegate
    const reviewerInbox = await notificationService.Search(item.original.actor, {
        pageNumber: 1,
        pageSize: 20,
        search: [{ name: "kind", condition: "EQUAL", value: "TASK_OVERDUE_REMINDER" }],
        orderBy: "createdAt desc",
    });
    expect(reviewerInbox.items.find((entry) => entry.taskId === stage1Slot.slotId)?.requestId).toBe(submitted.id);

    const delegateInbox = await notificationService.Search(item.delegate.actor, {
        pageNumber: 1,
        pageSize: 20,
        search: [{ name: "kind", condition: "EQUAL", value: "TASK_OVERDUE_REMINDER" }],
        orderBy: "createdAt desc",
    });
    expect(delegateInbox.items.find((entry) => entry.taskId === stage1Slot.slotId)?.requestId).toBe(submitted.id);

    // Expired/revoked delegates and disabled admin received zero notifications for this slot
    const excludedRows = await db
        .select()
        .from(notifications)
        .where(and(
            eq(notifications.taskId, stage1Slot.slotId),
            inArray(notifications.recipientId, [expiredDelegate.id, revokedDelegate.id, disabledAdmin.id]),
        ));
    expect(excludedRows).toHaveLength(0);

    // Outbox events recorded for each scheduled job event
    const outboxRows = await db
        .select()
        .from(requestOutboxEvents)
        .where(inArray(requestOutboxEvents.eventKey, slotEvents.map((event) => event.logicalEventKey)));
    expect(outboxRows).toHaveLength(slotEvents.length);

    // Immediate re-run is idempotent: zero duplicates
    const secondRun = await sla.ProcessDue(100);
    expect(secondRun).toEqual({ processedCount: 0, reminderCount: 0, escalationCount: 0 });

    // Reassignment preserves dueAt, sends reminder to new reviewer, and does NOT re-escalate admin
    const reassigned = await assignments.Reassign(
        item.admin.actor,
        stage1Slot.slotId,
        { reviewerId: item.replacement.id, expectedVersion: 0, reason: "Cover overdue queue" },
        randomUUID(),
    );
    expect(reassigned.dueAt).toBe(pastDueAt.toISOString());
    expect(reassigned.version).toBe(1);

    const thirdRun = await sla.ProcessDue(100);
    expect(thirdRun.processedCount).toBe(1);
    expect(thirdRun.reminderCount).toBe(1);
    expect(thirdRun.escalationCount).toBe(0);

    const afterReassignEvents = await db
        .select()
        .from(scheduledJobEvents)
        .where(eq(scheduledJobEvents.taskId, stage1Slot.slotId));
    expect(afterReassignEvents.filter((event) => event.recipientId === item.replacement.id)).toHaveLength(1);
    expect(afterReassignEvents.filter((event) => event.recipientId === item.original.id)).toHaveLength(1);
    expect(afterReassignEvents.filter((event) => event.eventType === "TASK_ESCALATED" && event.recipientId === item.admin.id)).toHaveLength(1);

    }
    finally
    {
        const [current] = await db.select().from(requests).where(eq(requests.id, submitted.id));
        if (current?.status === "PENDING") await item.service.Mutate(item.owner.actor, "withdraw", submitted.id, { expectedVersion: current.version }, randomUUID());
    }
});

test("BR-064: terminal (approved) and withdrawn tasks receive zero SLA reminders or escalations", async () =>
{
    const now = new Date("2026-05-04T06:00:00.000Z");
    const pastDueAt = new Date("2020-01-01T09:10:00.000Z");
    const item = await managementFixture(db);
    const approvedSub = await item.submit();
    const withdrawnSub = await item.submit();
    const approvedSlotId = approvedSub.currentApprovers[0]!.slotId;
    const withdrawnSlotId = withdrawnSub.currentApprovers[0]!.slotId;

    await db.update(approvalSlots).set({ dueAt: pastDueAt }).where(inArray(approvalSlots.id, [approvedSlotId, withdrawnSlotId]));
    await decisions.Decide(item.original.actor, approvedSlotId, { decision: "APPROVE", expectedVersion: 0 }, randomUUID());
    await item.service.Mutate(item.owner.actor, "withdraw", withdrawnSub.id, { expectedVersion: withdrawnSub.version }, randomUUID());

    const sla = new SlaService(new SlaUnitOfWork(db), () => now);
    await sla.ProcessDue(100);

    const events = await db
        .select()
        .from(scheduledJobEvents)
        .where(inArray(scheduledJobEvents.taskId, [approvedSlotId, withdrawnSlotId]));
    expect(events).toHaveLength(0);
});

test("EC-17: completed overdue tasks never starve later batches", async () =>
{
    const now = new Date("2026-05-04T06:00:00.000Z");
    const item = await managementFixture(db);
    const submissions = await Promise.all([item.submit(), item.submit(), item.submit()]);
    const slotIds = submissions.map((entry) => entry.currentApprovers[0]!.slotId);

    const sla = new SlaService(new SlaUnitOfWork(db), () => now);
    await drainBacklog(sla);
    try
    {
    const deadlines = [
        new Date("2019-01-01T09:00:00.000Z"),
        new Date("2019-01-01T09:01:00.000Z"),
        new Date("2019-01-01T09:02:00.000Z"),
    ];
    for (let index = 0; index < slotIds.length; index++)
    {
        await db.update(approvalSlots).set({ dueAt: deadlines[index]! }).where(eq(approvalSlots.id, slotIds[index]!));
    }

    const batch1 = await sla.ProcessDue(2);
    expect(batch1.processedCount).toBe(2);

    const eventsAfterBatch1 = await db
        .select()
        .from(scheduledJobEvents)
        .where(inArray(scheduledJobEvents.taskId, slotIds));
    const processedAfterBatch1 = new Set(eventsAfterBatch1.map((event) => event.taskId));
    expect(processedAfterBatch1.has(slotIds[0]!)).toBe(true);
    expect(processedAfterBatch1.has(slotIds[1]!)).toBe(true);
    expect(processedAfterBatch1.has(slotIds[2]!)).toBe(false);

    const batch2 = await sla.ProcessDue(2);
    expect(batch2.processedCount).toBeGreaterThanOrEqual(1);
    const eventsAfterBatch2 = await db
        .select()
        .from(scheduledJobEvents)
        .where(eq(scheduledJobEvents.taskId, slotIds[2]!));
    expect(eventsAfterBatch2.length).toBeGreaterThanOrEqual(1);

    const batch3 = await sla.ProcessDue(2);
    expect(batch3).toEqual({ processedCount: 0, reminderCount: 0, escalationCount: 0 });

    }
    finally
    {
        for (const sub of submissions)
        {
            const [current] = await db.select().from(requests).where(eq(requests.id, sub.id));
            if (current?.status === "PENDING") await item.service.Mutate(item.owner.actor, "withdraw", sub.id, { expectedVersion: current.version }, randomUUID());
        }
    }
});

test("dual-role administrator and reviewer receives one reminder and one escalation without duplicate reminders", async () =>
{
    const now = new Date("2026-05-04T06:00:00.000Z");
    const pastDueAt = new Date("2020-01-01T09:20:00.000Z");
    const item = await managementFixture(db);
    await db.update(users).set({ isActive: true }).where(eq(users.id, item.original.id));
    await db
        .insert(userRoles)
        .values({ userId: item.original.id, roleCode: "ADMINISTRATOR" })
        .onConflictDoNothing();

    const sub = await item.submit();
    const slotId = sub.currentApprovers[0]!.slotId;
    await db.update(approvalSlots).set({ dueAt: pastDueAt }).where(eq(approvalSlots.id, slotId));

    const sla = new SlaService(new SlaUnitOfWork(db), () => now);
    await sla.ProcessDue(100);

    const eventsForDualUser = await db
        .select()
        .from(scheduledJobEvents)
        .where(and(eq(scheduledJobEvents.taskId, slotId), eq(scheduledJobEvents.recipientId, item.original.id)));

    expect(eventsForDualUser.filter((event) => event.eventType === "TASK_OVERDUE_REMINDER")).toHaveLength(1);
    expect(eventsForDualUser.filter((event) => event.eventType === "TASK_ESCALATED")).toHaveLength(1);

    await item.service.Mutate(item.owner.actor, "withdraw", sub.id, { expectedVersion: sub.version }, randomUUID());
});


test.each(["inactive", "role removed", "requester", "eligible"])("%s grantor delegate reminder eligibility and admin escalation", async (reason) =>
{
    const now = new Date("2026-05-04T06:00:00.000Z");
    const item = await managementFixture(db);
    const submitted = await item.submit();
    const slotId = submitted.currentApprovers[0]!.slotId;
    const grantorId = reason === "requester" ? item.owner.id : item.original.id;
    if (reason === "inactive") await db.update(users).set({ isActive: false }).where(eq(users.id, grantorId));
    if (reason === "role removed") await db.delete(userRoles).where(and(eq(userRoles.userId, grantorId), eq(userRoles.roleCode, "REVIEWER")));
    if (reason === "requester")
    {
        await db.insert(userRoles).values({ userId: grantorId, roleCode: "REVIEWER" }).onConflictDoNothing();
        await db.update(approvalSlots).set({ reviewerId: grantorId }).where(eq(approvalSlots.id, slotId));
    }
    await db.update(approvalSlots).set({ dueAt: new Date("2020-01-01T09:00:00.000Z") }).where(eq(approvalSlots.id, slotId));
    await db.insert(reviewerDelegations).values({ id: randomUUID(), originalReviewerId: grantorId, delegateUserId: item.delegate.id, startsAt: new Date(now.getTime() - 60000), endsAt: new Date(now.getTime() + 60000), taskIds: [slotId] });
    const unit = new SlaUnitOfWork(db);
    await new SlaService(unit, () => now).ProcessDue(100);
    const events = await db.select().from(scheduledJobEvents).where(eq(scheduledJobEvents.taskId, slotId));
    const reminders = events.filter((event) => event.eventType === "TASK_OVERDUE_REMINDER");
    if (reason === "eligible") expect(reminders.map((event) => event.recipientId).sort()).toEqual([item.original.id, item.delegate.id].sort());
    else expect(reminders).toHaveLength(0);
    expect(events.some((event) => event.eventType === "TASK_ESCALATED" && event.recipientId === item.admin.id)).toBe(true);
    expect((await unit.SelectOverdueCandidates(now, 100)).some((candidate) => candidate.slotId === slotId)).toBe(false);
    await item.service.Mutate(item.owner.actor, "withdraw", submitted.id, { expectedVersion: submitted.version }, randomUUID());
});

test("DB-14 / OPS-04: interrupted scheduler transaction after event claim rolls back completely and recovers on a fresh runner connection", async () =>
{
    const now = new Date("2026-05-04T06:00:00.000Z");
    const pastDueAt = new Date("2018-01-01T09:00:00.000Z");
    const item = await managementFixture(db);
    const submitted = await item.submit();
    const slotId = submitted.currentApprovers[0]!.slotId;

    await drainBacklog(new SlaService(new SlaUnitOfWork(db), () => now));

    const runner1 = createTestDatabase();
    let runner1Closed = false;
    let runner2: ReturnType<typeof createTestDatabase> | null = null;

    try
    {
        await db.update(approvalSlots).set({ dueAt: pastDueAt }).where(eq(approvalSlots.id, slotId));

        const [slotBefore] = await db.select().from(approvalSlots).where(eq(approvalSlots.id, slotId));
        const [requestBefore] = await db.select().from(requests).where(eq(requests.id, submitted.id));
        const initialEvents = await db.select().from(scheduledJobEvents).where(eq(scheduledJobEvents.taskId, slotId));
        const initialNotifications = await db.select().from(notifications).where(eq(notifications.taskId, slotId));
        const readSlotOutbox = async () =>
            (await db.select().from(requestOutboxEvents)).filter((row) => row.eventKey.includes(`:${slotId}:`));
        const initialOutbox = await readSlotOutbox();

        expect(initialEvents).toHaveLength(0);
        expect(initialNotifications.map((row) => row.kind)).toEqual(["TASK_ASSIGNED"]);
        expect(initialOutbox).toHaveLength(0);

        let injectFailure = true;
        let failedAfterClaim = false;
        const baseUnit1 = new SlaUnitOfWork(runner1.connection);
        const faultUnit: ISlaUnitOfWork = {
            SelectOverdueCandidates: (runAt, limit) => baseUnit1.SelectOverdueCandidates(runAt, limit),
            Run: (operation) =>
                runner1.connection.transaction((tx) =>
                {
                    const wrappedTx = new Proxy(tx, {
                        get(target, prop, receiver)
                        {
                            if (prop === "insert")
                            {
                                return ((table: Parameters<typeof tx.insert>[0]) =>
                                {
                                    if (injectFailure && table === requestOutboxEvents)
                                    {
                                        failedAfterClaim = true;
                                        throw new Error("simulated-sla-outbox-failure");
                                    }
                                    return target.insert(table);
                                }) as typeof tx.insert;
                            }
                            return Reflect.get(target, prop, receiver);
                        },
                    });
                    return operation(new SlaRepository(wrappedTx));
                }),
        };

        const failingRunner = new SlaService(faultUnit, () => now);
        await expect(failingRunner.ProcessDue(100)).rejects.toThrow("simulated-sla-outbox-failure");
        expect(failedAfterClaim).toBe(true);

        // Failed transaction rolled back claim, notification, and outbox writes completely
        expect(await db.select().from(scheduledJobEvents).where(eq(scheduledJobEvents.taskId, slotId))).toEqual(initialEvents);
        expect(await db.select().from(notifications).where(eq(notifications.taskId, slotId))).toEqual(initialNotifications);
        expect(await readSlotOutbox()).toEqual(initialOutbox);

        // Remove injected failure, close original runner connection, and recover on a fresh runner connection
        injectFailure = false;
        await runner1.Close();
        runner1Closed = true;

        runner2 = createTestDatabase();
        const recoveredRunner = new SlaService(new SlaUnitOfWork(runner2.connection), () => now);
        const recoveryResult = await recoveredRunner.ProcessDue(100);
        expect(recoveryResult.processedCount).toBe(1);
        expect(recoveryResult.reminderCount).toBe(1);
        expect(recoveryResult.escalationCount).toBeGreaterThanOrEqual(1);

        const recoveredEvents = await runner2.connection
            .select()
            .from(scheduledJobEvents)
            .where(eq(scheduledJobEvents.taskId, slotId));
        const recoveredReminders = recoveredEvents.filter((event) => event.eventType === "TASK_OVERDUE_REMINDER");
        const recoveredEscalations = recoveredEvents.filter((event) => event.eventType === "TASK_ESCALATED");
        expect(recoveredReminders.map((event) => event.recipientId)).toEqual([item.original.id]);
        expect(recoveredEscalations.some((event) => event.recipientId === item.admin.id)).toBe(true);
        expect(new Set(recoveredEscalations.map((event) => event.recipientId)).size).toBe(recoveredEscalations.length);

        const recoveredSlaNotifications = (await runner2.connection
            .select()
            .from(notifications)
            .where(eq(notifications.taskId, slotId)))
            .filter((row) => row.kind === "TASK_OVERDUE_REMINDER" || row.kind === "TASK_ESCALATED");
        expect(recoveredSlaNotifications).toHaveLength(recoveredEvents.length);
        expect(recoveredSlaNotifications.map((row) => row.logicalEventKey).sort()).toEqual(
            recoveredEvents.map((event) => event.logicalEventKey).sort(),
        );

        const recoveredOutbox = await readSlotOutbox();
        expect(recoveredOutbox).toHaveLength(recoveredEvents.length);
        expect(recoveredOutbox.map((row) => row.eventKey).sort()).toEqual(
            recoveredEvents.map((event) => event.logicalEventKey).sort(),
        );

        // Immediate repeat produces zero additional effects
        const repeatResult = await recoveredRunner.ProcessDue(100);
        expect(repeatResult).toEqual({ processedCount: 0, reminderCount: 0, escalationCount: 0 });
        expect(await runner2.connection.select().from(scheduledJobEvents).where(eq(scheduledJobEvents.taskId, slotId))).toHaveLength(
            recoveredEvents.length,
        );
        expect(await readSlotOutbox()).toHaveLength(recoveredOutbox.length);

        // Assignee, task version, deadline, slot status, and request status remain unchanged
        const [slotAfter] = await runner2.connection.select().from(approvalSlots).where(eq(approvalSlots.id, slotId));
        const [requestAfter] = await runner2.connection.select().from(requests).where(eq(requests.id, submitted.id));
        expect(slotAfter?.reviewerId).toBe(slotBefore!.reviewerId);
        expect(slotAfter?.version).toBe(slotBefore!.version);
        expect(slotAfter?.dueAt?.toISOString()).toBe(pastDueAt.toISOString());
        expect(slotAfter?.status).toBe("ACTIONABLE");
        expect(requestAfter?.status).toBe(requestBefore!.status);
    }
    finally
    {
        if (!runner1Closed) await runner1.Close();
        if (runner2) await runner2.Close();
        const [current] = await db.select().from(requests).where(eq(requests.id, submitted.id));
        if (current?.status === "PENDING")
        {
            await item.service.Mutate(item.owner.actor, "withdraw", submitted.id, { expectedVersion: current.version }, randomUUID());
        }
    }
});

test("S-05 / OPS-03: reassigning an overdue slot A -> B -> A emits one reminder per assignment version while preserving dueAt and deduplicating admin escalation", async () =>
{
    const now = new Date("2026-05-04T06:00:00.000Z");
    const pastDueAt = new Date("2018-02-01T09:00:00.000Z");
    const item = await managementFixture(db);
    const submitted = await item.submit();
    const slotId = submitted.currentApprovers[0]!.slotId;
    const sla = new SlaService(new SlaUnitOfWork(db), () => now);

    await drainBacklog(sla);

    try
    {
        await db.update(approvalSlots).set({ dueAt: pastDueAt }).where(eq(approvalSlots.id, slotId));

        // Version 0 (Reviewer A): 1 reminder for A (:v0:) + 1 escalation per active admin
        const firstRun = await sla.ProcessDue(100);
        expect(firstRun.processedCount).toBe(1);
        expect(firstRun.reminderCount).toBe(1);
        expect(firstRun.escalationCount).toBeGreaterThanOrEqual(1);

        // Reassign A -> B (Version 1): dueAt unchanged, 1 reminder for B (:v1:), 0 new escalations
        const toB = await assignments.Reassign(
            item.admin.actor,
            slotId,
            { reviewerId: item.replacement.id, expectedVersion: 0, reason: "Temporary handoff to B" },
            randomUUID(),
        );
        expect(toB.version).toBe(1);
        expect(toB.dueAt).toBe(pastDueAt.toISOString());

        const secondRun = await sla.ProcessDue(100);
        expect(secondRun).toEqual({ processedCount: 1, reminderCount: 1, escalationCount: 0 });

        // Reassign B -> A (Version 2): dueAt unchanged, 1 new reminder for A (:v2:), 0 new escalations
        const backToA = await assignments.Reassign(
            item.admin.actor,
            slotId,
            { reviewerId: item.original.id, expectedVersion: 1, reason: "Return responsibility to A" },
            randomUUID(),
        );
        expect(backToA.version).toBe(2);
        expect(backToA.dueAt).toBe(pastDueAt.toISOString());

        const thirdRun = await sla.ProcessDue(100);
        expect(thirdRun).toEqual({ processedCount: 1, reminderCount: 1, escalationCount: 0 });

        // Repeat run on Version 2 produces zero duplicates
        const repeatRun = await sla.ProcessDue(100);
        expect(repeatRun).toEqual({ processedCount: 0, reminderCount: 0, escalationCount: 0 });

        const slotEvents = await db.select().from(scheduledJobEvents).where(eq(scheduledJobEvents.taskId, slotId));
        const aReminders = slotEvents.filter(
            (event) => event.eventType === "TASK_OVERDUE_REMINDER" && event.recipientId === item.original.id,
        );
        const bReminders = slotEvents.filter(
            (event) => event.eventType === "TASK_OVERDUE_REMINDER" && event.recipientId === item.replacement.id,
        );
        const adminEscalations = slotEvents.filter(
            (event) => event.eventType === "TASK_ESCALATED" && event.recipientId === item.admin.id,
        );

        expect(aReminders.map((event) => event.logicalEventKey).sort()).toEqual([
            `sla-reminder:${slotId}:${pastDueAt.toISOString()}:v0:${item.original.id}`,
            `sla-reminder:${slotId}:${pastDueAt.toISOString()}:v2:${item.original.id}`,
        ]);
        expect(bReminders.map((event) => event.logicalEventKey)).toEqual([
            `sla-reminder:${slotId}:${pastDueAt.toISOString()}:v1:${item.replacement.id}`,
        ]);
        expect(adminEscalations).toHaveLength(1);

        const aReminderNotifications = (await db
            .select()
            .from(notifications)
            .where(and(eq(notifications.taskId, slotId), eq(notifications.recipientId, item.original.id))))
            .filter((row) => row.kind === "TASK_OVERDUE_REMINDER");
        expect(aReminderNotifications).toHaveLength(2);
    }
    finally
    {
        const [current] = await db.select().from(requests).where(eq(requests.id, submitted.id));
        if (current?.status === "PENDING")
        {
            await item.service.Mutate(item.owner.actor, "withdraw", submitted.id, { expectedVersion: current.version }, randomUUID());
        }
    }
});
