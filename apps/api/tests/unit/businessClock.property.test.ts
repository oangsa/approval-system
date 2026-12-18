import * as fc from "fast-check";
import { expect, test } from "vitest";
import { businessDueAt, isTaskOverdue } from "../../src/Domains/Sla/BusinessClock";
import { buildEscalationEventKey, buildReminderEventKey, isSlaEligible } from "../../src/Domains/Sla/SlaRules";

const instant = fc.date({ min: new Date("2020-01-01"), max: new Date("2040-01-01"), noInvalidDate: true });
const duration = fc.integer({ min: 1, max: 525600 });

function countWorkingTime(start: Date, minutes: number): Date
{
    const opening = new Date(start);
    opening.setUTCHours(2, 0, 0, 0);
    let remaining = minutes * 60000;
    for (;;)
    {
        if (opening.getUTCDay() !== 0 && opening.getUTCDay() !== 6)
        {
            const from = Math.max(start.getTime(), opening.getTime());
            const available = Math.max(0, opening.getTime() + 8 * 3600000 - from);
            if (remaining <= available) return new Date(from + remaining);
            remaining -= available;
        }
        opening.setUTCDate(opening.getUTCDate() + 1);
    }
}

test("BR-062 deadlines match daily Bangkok working intervals including exact closing and weekends", () =>
{
    const boundary = fc.tuple(instant, fc.constantFrom(2, 10), fc.constantFrom(-1, 0, 1))
        .map(([date, hour, offset]) => new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate(), hour) + offset));
    fc.assert(fc.property(fc.oneof(instant, boundary), fc.oneof(duration, fc.constantFrom(1, 480, 960, 2400)), (start, minutes) =>
    {
        const expected = countWorkingTime(start, minutes);
        expect(businessDueAt(start, minutes)).toEqual(expected);
    }), {
        numRuns: 100,
        examples: [[new Date("2025-01-01T09:00:00+07:00"), 480], [new Date("2026-11-06T17:00:00+07:00"), 1]],
    });
});

test("later starts and longer durations cannot shorten deadlines, and zero is an identity", () =>
{
    fc.assert(fc.property(instant, duration, duration, fc.nat(604800000), (start, a, b, delay) =>
    {
        const time = start.getTime();
        const due = businessDueAt(start, Math.min(a, b));
        expect(due.getTime()).toBeGreaterThanOrEqual(time);
        expect(businessDueAt(start, Math.max(a, b)).getTime()).toBeGreaterThanOrEqual(due.getTime());
        expect(businessDueAt(new Date(time + delay), Math.min(a, b)).getTime()).toBeGreaterThanOrEqual(due.getTime());
        expect(businessDueAt(businessDueAt(start, 0), 0).getTime()).toBe(time);
        expect(businessDueAt(start, -a).getTime()).toBe(time);
        expect(start.getTime()).toBe(time);
    }), { numRuns: 100 });
});

test("only current active pending tasks qualify at or after the deadline", () =>
{
    fc.assert(fc.property(instant, fc.constantFrom(-1, 0, 1), (dueAt, offset) =>
    {
        const now = new Date(dueAt.getTime() + offset);
        const input = {
            requestStatus: "PENDING", cycleIsActive: true, currentCycleId: "current", cycleId: "current",
            stageStatus: "ACTIVE", slotStatus: "ACTIONABLE", dueAt, now,
        };
        expect(isTaskOverdue("ACTIONABLE", dueAt, now)).toBe(offset >= 0);
        expect(isSlaEligible(input)).toBe(offset >= 0);
        for (const change of [
            { currentCycleId: null }, { cycleId: "old" }, { cycleIsActive: false }, { stageStatus: "WAITING" },
            { requestStatus: "WITHDRAWN" }, { slotStatus: "APPROVED" }, { slotStatus: "WAITING" }, { dueAt: null },
        ])
        {
            expect(isSlaEligible({ ...input, ...change })).toBe(false);
        }
    }), { numRuns: 100 });
});

test("deadline event keys are stable across retries and versioned only for reminders", () =>
{
    fc.assert(fc.property(fc.uuid(), instant, fc.nat(10000), fc.uuid(), (slot, due, version, user) =>
    {
        const reminder = buildReminderEventKey(slot, due, version, user);
        const escalation = buildEscalationEventKey(slot, due, user);
        expect(buildReminderEventKey(slot, new Date(due), version, user)).toBe(reminder);
        expect(buildReminderEventKey(slot, due, version + 1, user)).not.toBe(reminder);
        expect(buildEscalationEventKey(slot, new Date(due), user)).toBe(escalation);
        expect(buildEscalationEventKey(slot, new Date(due.getTime() + 1), user)).not.toBe(escalation);
        expect(escalation).not.toBe(reminder);
    }), { numRuns: 100 });
});
