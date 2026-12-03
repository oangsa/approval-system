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
import { SlaUnitOfWork } from "../../src/Infrastructures/Database/Repositories/SlaRepository";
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
