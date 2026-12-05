import { randomUUID } from "node:crypto";
import { describe, expect, test } from "vitest";
import { SlaService } from "../../src/Applications/Sla/SlaService";
import type { IClaimSlaEventInput, ISlaCandidate, ISlaLockedSlot, ISlaRepository, ISlaUnitOfWork } from "../../src/Domains/Sla/Ports";
import {
    buildEscalationEventKey,
    buildEscalationNotification,
    buildOverdueReminderNotification,
    buildReminderEventKey,
    isSlaEligible,
} from "../../src/Domains/Sla/SlaRules";

describe("SLA domain rules", () =>
{
    const baseInput = {
        requestStatus: "PENDING",
        cycleIsActive: true,
        currentCycleId: "cycle-1",
        cycleId: "cycle-1",
        stageStatus: "ACTIVE",
        slotStatus: "ACTIONABLE",
        dueAt: new Date("2026-05-04T05:00:00.000Z"),
        now: new Date("2026-05-04T05:00:00.000Z"),
    };

    test("isSlaEligible accepts active actionable overdue slots at and past dueAt", () =>
    {
        expect(isSlaEligible(baseInput)).toBe(true);
        expect(isSlaEligible({
            ...baseInput,
            now: new Date("2026-05-04T05:01:00.000Z"),
        })).toBe(true);
    });

    test("isSlaEligible rejects future deadlines, null dueAt, WAITING, terminal, and inactive states", () =>
    {
        expect(isSlaEligible({ ...baseInput, now: new Date("2026-05-04T04:59:59.999Z") })).toBe(false);
        expect(isSlaEligible({ ...baseInput, dueAt: null })).toBe(false);
        expect(isSlaEligible({ ...baseInput, slotStatus: "WAITING" })).toBe(false);
        expect(isSlaEligible({ ...baseInput, slotStatus: "APPROVED" })).toBe(false);
        expect(isSlaEligible({ ...baseInput, slotStatus: "REJECTED" })).toBe(false);
        expect(isSlaEligible({ ...baseInput, slotStatus: "RETURNED" })).toBe(false);
        expect(isSlaEligible({ ...baseInput, slotStatus: "CANCELLED" })).toBe(false);
        expect(isSlaEligible({ ...baseInput, stageStatus: "WAITING" })).toBe(false);
        expect(isSlaEligible({ ...baseInput, stageStatus: "COMPLETED" })).toBe(false);
        expect(isSlaEligible({ ...baseInput, cycleIsActive: false })).toBe(false);
        expect(isSlaEligible({ ...baseInput, currentCycleId: "cycle-2" })).toBe(false);
        expect(isSlaEligible({ ...baseInput, currentCycleId: null })).toBe(false);
        expect(isSlaEligible({ ...baseInput, requestStatus: "WITHDRAWN" })).toBe(false);
        expect(isSlaEligible({ ...baseInput, requestStatus: "APPROVED" })).toBe(false);
    });

    test("event key builders separate per-version reminders from deadline-scoped admin escalations", () =>
    {
        const dueAt = new Date("2026-05-04T05:00:00.000Z");
        const slotId = "slot-1";
        const r1 = buildReminderEventKey(slotId, dueAt, 0, "rev-1");
        const r2 = buildReminderEventKey(slotId, dueAt, 1, "rev-2");
        const r1ReassignedBack = buildReminderEventKey(slotId, dueAt, 2, "rev-1");
        const e1 = buildEscalationEventKey(slotId, dueAt, "admin-1");
        const e1AfterReassign = buildEscalationEventKey(slotId, dueAt, "admin-1");

        expect(r1).toBe("sla-reminder:slot-1:2026-05-04T05:00:00.000Z:v0:rev-1");
        expect(r2).toBe("sla-reminder:slot-1:2026-05-04T05:00:00.000Z:v1:rev-2");
        expect(r1ReassignedBack).toBe("sla-reminder:slot-1:2026-05-04T05:00:00.000Z:v2:rev-1");
        expect(e1).toBe("sla-escalated:slot-1:2026-05-04T05:00:00.000Z:admin-1");
        expect(e1AfterReassign).toBe(e1);
    });

    test("notification builders preserve routing safety for admin escalations and include requestId for reminders", () =>
    {
        const reminder = buildOverdueReminderNotification({
            requestId: "req-1",
            slotId: "slot-1",
            requestNumber: "REQ-00000042",
            stageNumber: 1,
        });
        expect(reminder).toMatchObject({
            kind: "TASK_OVERDUE_REMINDER",
            requestId: "req-1",
            taskId: "slot-1",
        });
        expect(reminder.title).toContain("REQ-00000042");
        expect(reminder.message).toContain("Stage 1");
        expect(reminder.message).toContain("REQ-00000042");

        const escalation = buildEscalationNotification({
            slotId: "slot-1",
            requestNumber: "REQ-00000042",
            stageNumber: 2,
        });
        expect(escalation).toMatchObject({
            kind: "TASK_ESCALATED",
            taskId: "slot-1",
        });
        expect(escalation.requestId).toBeUndefined();
        expect("requestId" in escalation).toBe(false);
        expect(escalation.title).toContain("REQ-00000042");
        expect(escalation.message).toContain("Stage 2");
    });

    test("SlaService deduplicates reminder recipients while allowing independent escalation key for dual-role admin", async () =>
    {
        const now = new Date("2026-05-04T06:00:00.000Z");
        const dueAt = new Date("2026-05-04T05:00:00.000Z");
        const dualRoleId = randomUUID();
        const delegateId = randomUUID();
        const slotId = randomUUID();
        const requestId = randomUUID();
        const cycleId = randomUUID();

        const claimed = new Set<string>();
        const recorded: IClaimSlaEventInput[] = [];

        const locked: ISlaLockedSlot = {
            requestId,
            requesterId: randomUUID(),
            requestNumber: "REQ-00000099",
            requestStatus: "PENDING",
            currentCycleId: cycleId,
            cycleId,
            cycleIsActive: true,
            stageId: randomUUID(),
            stageNumber: 1,
            stageStatus: "ACTIVE",
            slotId,
            slotStatus: "ACTIONABLE",
            slotVersion: 0,
            reviewerId: dualRoleId,
            dueAt,
            eligibleReviewerId: dualRoleId,
            eligibleDelegateIds: [dualRoleId, delegateId, delegateId],
            activeAdminIds: [dualRoleId],
        };

        const repo: ISlaRepository = {
            LockSlot: async () => locked,
            ClaimAndRecordNotification: async (input) =>
            {
                if (claimed.has(input.logicalEventKey))
                {
                    return false;
                }
                claimed.add(input.logicalEventKey);
                recorded.push(input);
                return true;
            },
        };

        const unit: ISlaUnitOfWork = {
            SelectOverdueCandidates: async (): Promise<ISlaCandidate[]> => [{ slotId, requestId }],
            Run: async (operation) => operation(repo),
        };

        const service = new SlaService(unit, () => now);
        const summary = await service.ProcessDue(50);

        expect(summary).toEqual({ processedCount: 1, reminderCount: 2, escalationCount: 1 });
        expect(recorded.filter((item) => item.eventType === "TASK_OVERDUE_REMINDER").map((item) => item.recipientId)).toEqual([dualRoleId, delegateId]);
        expect(recorded.filter((item) => item.eventType === "TASK_ESCALATED").map((item) => item.recipientId)).toEqual([dualRoleId]);
        expect(recorded.find((item) => item.eventType === "TASK_ESCALATED")?.notification.requestId).toBeUndefined();
    });
});
