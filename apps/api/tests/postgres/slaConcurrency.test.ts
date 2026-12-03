import { randomUUID } from "node:crypto";
import { afterAll, expect, test, vi } from "vitest";
import { eq, sql } from "drizzle-orm";
import { DecisionService } from "../../src/Applications/Approvals/DecisionService";
import { SlaService } from "../../src/Applications/Sla/SlaService";
import { DecisionRepository, DecisionUnitOfWork } from "../../src/Infrastructures/Database/Repositories/DecisionRepository";
import { SlaRepository, SlaUnitOfWork } from "../../src/Infrastructures/Database/Repositories/SlaRepository";
import { approvalSlots, notifications, requests, scheduledJobEvents, userRoles, users } from "../../src/Infrastructures/Database/schema";
import { managementFixture } from "../helpers/reviewerManagementFixture";
import { createTestDatabase } from "../helpers/testDatabase";

const databaseA = createTestDatabase();
const databaseB = createTestDatabase();
const db = databaseA.connection;

afterAll(async () =>
{
    await databaseA.Close();
    await databaseB.Close();
});


async function drainBacklog(sla: SlaService): Promise<void>
{
    for (let attempt = 0; attempt < 100; attempt++)
    {
        if ((await sla.ProcessDue(500)).processedCount === 0) return;
    }
    throw new Error("SLA backlog did not drain after 100 batches");
}

test("CX-13: two independent database connections concurrently running ProcessDue emit exactly one reminder and one escalation per recipient", async () =>
{
    const now = new Date("2026-05-04T06:00:00.000Z");
    const pastDueAt = new Date("2018-01-01T09:00:00.000Z");
    const item = await managementFixture(db);
    const sub = await item.submit();
    const slotId = sub.currentApprovers[0]!.slotId;
    await drainBacklog(new SlaService(new SlaUnitOfWork(db), () => now));
    try
    {
    await db.update(approvalSlots).set({ dueAt: pastDueAt }).where(eq(approvalSlots.id, slotId));

    const activeAdmins = await db
        .select({ id: users.id })
        .from(users)
        .innerJoin(userRoles, eq(users.id, userRoles.userId))
        .where(sql`${users.isActive} = true AND ${userRoles.roleCode} = 'ADMINISTRATOR'`);

    let arrivals = 0;
    let release!: () => void;
    const gate = new Promise<void>((resolve) =>
    {
        release = resolve;
    });

    const originalLock = SlaRepository.prototype.LockSlot;
    const spy = vi.spyOn(SlaRepository.prototype, "LockSlot").mockImplementation(async function (this: SlaRepository, targetSlotId, at)
    {
        if (targetSlotId === slotId && ++arrivals === 2)
        {
            release();
        }
        if (targetSlotId === slotId)
        {
            await gate;
        }
        return originalLock.call(this, targetSlotId, at);
    });

    const slaA = new SlaService(new SlaUnitOfWork(databaseA.connection), () => now);
    const slaB = new SlaService(new SlaUnitOfWork(databaseB.connection), () => now);

    let resultA!: Awaited<ReturnType<SlaService["ProcessDue"]>>;
    let resultB!: Awaited<ReturnType<SlaService["ProcessDue"]>>;
    try
    {
        [resultA, resultB] = await Promise.all([slaA.ProcessDue(10), slaB.ProcessDue(10)]);
    }
    finally
    {
        spy.mockRestore();
    }

    expect(resultA.reminderCount + resultB.reminderCount).toBe(1);
    expect(resultA.escalationCount + resultB.escalationCount).toBe(activeAdmins.length);

    const events = await db.select().from(scheduledJobEvents).where(eq(scheduledJobEvents.taskId, slotId));
    expect(events.filter((event) => event.eventType === "TASK_OVERDUE_REMINDER")).toHaveLength(1);
    expect(events.filter((event) => event.eventType === "TASK_ESCALATED")).toHaveLength(activeAdmins.length);

    const notices = await db.select().from(notifications).where(eq(notifications.taskId, slotId));
    expect(notices.filter((notice) => notice.kind === "TASK_ASSIGNED")).toHaveLength(1);
    expect(notices.filter((notice) => notice.kind === "TASK_OVERDUE_REMINDER" || notice.kind === "TASK_ESCALATED")).toHaveLength(1 + activeAdmins.length);

    }
    finally
    {
        const [current] = await db.select().from(requests).where(eq(requests.id, sub.id));
        if (current?.status === "PENDING") await item.service.Mutate(item.owner.actor, "withdraw", sub.id, { expectedVersion: current.version }, randomUUID());
    }
});

test("CX-13: concurrent DecisionService approval racing with SlaService.ProcessDue completes with zero deadlocks and no reminder if approved first", async () =>
{
    const now = new Date("2026-05-04T06:00:00.000Z");
    const pastDueAt = new Date("2018-01-01T09:05:00.000Z");
    const item = await managementFixture(db);
    const sub = await item.submit();
    const slotId = sub.currentApprovers[0]!.slotId;
    await drainBacklog(new SlaService(new SlaUnitOfWork(db), () => now));
    try
    {
    await db.update(approvalSlots).set({ dueAt: pastDueAt }).where(eq(approvalSlots.id, slotId));

    let decisionLocked!: () => void;
    const waitDecisionLocked = new Promise<void>((resolve) =>
    {
        decisionLocked = resolve;
    });
    let releaseDecisionSave!: () => void;
    const gateDecisionSave = new Promise<void>((resolve) =>
    {
        releaseDecisionSave = resolve;
    });

    const originalDecisionLock = DecisionRepository.prototype.Lock;
    const originalSlaLock = SlaRepository.prototype.LockSlot;

    const decisionLockSpy = vi.spyOn(DecisionRepository.prototype, "Lock").mockImplementation(async function (this: DecisionRepository, actor, taskId)
    {
        const locked = await originalDecisionLock.call(this, actor, taskId);
        if (taskId === slotId)
        {
            decisionLocked();
            await gateDecisionSave;
        }
        return locked;
    });

    const slaLockSpy = vi.spyOn(SlaRepository.prototype, "LockSlot").mockImplementation(async function (this: SlaRepository, targetSlotId, at)
    {
        if (targetSlotId === slotId)
        {
            await waitDecisionLocked;
            releaseDecisionSave();
        }
        return originalSlaLock.call(this, targetSlotId, at);
    });

    const decisionService = new DecisionService(new DecisionUnitOfWork(databaseA.connection));
    const slaService = new SlaService(new SlaUnitOfWork(databaseB.connection), () => now);

    try
    {
        const [decisionResult, slaResult] = await Promise.all([
            decisionService.Decide(item.original.actor, slotId, { decision: "APPROVE", expectedVersion: 0 }, randomUUID()),
            slaService.ProcessDue(10),
        ]);
        expect(decisionResult.requestStatus).toBe("APPROVED");
        expect(slaResult).toEqual({ processedCount: 0, reminderCount: 0, escalationCount: 0 });
    }
    finally
    {
        decisionLockSpy.mockRestore();
        slaLockSpy.mockRestore();
    }

    const events = await db.select().from(scheduledJobEvents).where(eq(scheduledJobEvents.taskId, slotId));
    expect(events).toHaveLength(0);
    const notices = await db.select().from(notifications).where(eq(notifications.taskId, slotId));
    expect(notices.filter((notice) => notice.kind === "TASK_ASSIGNED")).toHaveLength(1);
    expect(notices.filter((notice) => notice.kind === "TASK_OVERDUE_REMINDER" || notice.kind === "TASK_ESCALATED")).toHaveLength(0);
    }
    finally
    {
        const [current] = await db.select().from(requests).where(eq(requests.id, sub.id));
        if (current?.status === "PENDING") await item.service.Mutate(item.owner.actor, "withdraw", sub.id, { expectedVersion: current.version }, randomUUID());
    }
});
