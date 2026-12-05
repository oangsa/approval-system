import { describe, expect, test } from "vitest";
import { BANGKOK_OFFSET_MS, BUSINESS_END_MINUTE, BUSINESS_MINUTES_PER_DAY, BUSINESS_START_MINUTE, BUSINESS_TIMEZONE, businessDueAt, isTaskOverdue } from "../../src/Domains/Sla/BusinessClock";

describe("BusinessClock (UT-09, OPS-01, FT-047)", () =>
{
    test("exports canonical Asia/Bangkok business clock constants", () =>
    {
        expect(BUSINESS_TIMEZONE).toBe("Asia/Bangkok");
        expect(BANGKOK_OFFSET_MS).toBe(7 * 60 * 60 * 1000);
        expect(BUSINESS_START_MINUTE).toBe(540);
        expect(BUSINESS_END_MINUTE).toBe(1020);
        expect(BUSINESS_MINUTES_PER_DAY).toBe(480);
    });

    test.each([
        ["Mon 09:00 + 480m -> Mon 17:00 Bangkok", "2026-11-02T09:00:00+07:00", 480, "2026-11-02T17:00:00+07:00"],
        ["Mon 16:00 + 120m -> Tue 10:00 Bangkok", "2026-11-02T16:00:00+07:00", 120, "2026-11-03T10:00:00+07:00"],
        ["Fri 16:00 + 120m -> Mon 10:00 Bangkok", "2026-11-06T16:00:00+07:00", 120, "2026-11-09T10:00:00+07:00"],
        ["Sat 12:00 + 60m -> Mon 10:00 Bangkok", "2026-11-07T12:00:00+07:00", 60, "2026-11-09T10:00:00+07:00"],
        ["Tue 08:00 + 60m -> Tue 10:00 Bangkok", "2026-11-03T08:00:00+07:00", 60, "2026-11-03T10:00:00+07:00"],
        ["Fri 17:00 + 60m -> Mon 10:00 Bangkok", "2026-11-06T17:00:00+07:00", 60, "2026-11-09T10:00:00+07:00"],
        ["Sun 14:30 + 60m -> Mon 10:00 Bangkok", "2026-11-08T14:30:00+07:00", 60, "2026-11-09T10:00:00+07:00"],
        ["Mon 17:00 + 60m -> Tue 10:00 Bangkok", "2026-11-02T17:00:00+07:00", 60, "2026-11-03T10:00:00+07:00"],
        ["Mon 16:00 + 540m -> Tue 17:00 Bangkok", "2026-11-02T16:00:00+07:00", 540, "2026-11-03T17:00:00+07:00"],
        ["Fri 17:00 + 480m -> Mon 17:00 Bangkok", "2026-11-06T17:00:00+07:00", 480, "2026-11-09T17:00:00+07:00"],
    ])("%s", (_label, startIso, minutes, expectedIso) =>
    {
        const result = businessDueAt(new Date(startIso), minutes);
        expect(result.toISOString()).toBe(new Date(expectedIso).toISOString());
    });

    test("preserves seconds and milliseconds inside business hours and across rollover", () =>
    {
        const withinDay = businessDueAt(new Date("2026-11-02T10:15:30.250+07:00"), 45);
        expect(withinDay.toISOString()).toBe(new Date("2026-11-02T11:00:30.250+07:00").toISOString());

        const acrossDay = businessDueAt(new Date("2026-11-02T16:30:45.500+07:00"), 60);
        expect(acrossDay.toISOString()).toBe(new Date("2026-11-03T09:30:45.500+07:00").toISOString());

        const nearClose = businessDueAt(new Date("2026-11-06T16:59:59.999+07:00"), 1);
        expect(nearClose.toISOString()).toBe(new Date("2026-11-09T09:00:59.999+07:00").toISOString());
    });

    test("computes multi-week and 525600-minute durations in O(1) time", () =>
    {
        const twoWeeks = businessDueAt(new Date("2026-11-02T09:00:00+07:00"), 2400);
        expect(twoWeeks.toISOString()).toBe(new Date("2026-11-06T17:00:00+07:00").toISOString());

        const twoWeeksPlusMinute = businessDueAt(new Date("2026-11-02T09:00:00+07:00"), 2401);
        expect(twoWeeksPlusMinute.toISOString()).toBe(new Date("2026-11-09T09:01:00+07:00").toISOString());

        const start = new Date("2026-11-02T09:00:00+07:00");
        const startedAt = performance.now();
        const result = businessDueAt(start, 525600);
        const elapsedMs = performance.now() - startedAt;

        // 525600 business minutes = 1095 business days = 218 full weeks + 4 days -> 1530 calendar days later at 17:00 Bangkok.
        const expected = new Date(start.getTime() + 1530 * 24 * 60 * 60 * 1000 + 8 * 60 * 60 * 1000);
        expect(result.toISOString()).toBe(expected.toISOString());
        expect(elapsedMs).toBeLessThan(20);
    });

    test("isTaskOverdue evaluates ACTIONABLE boundary and ignores non-ACTIONABLE or null dueAt", () =>
    {
        const dueAt = new Date("2026-11-06T10:00:00.000Z");

        expect(isTaskOverdue("ACTIONABLE", dueAt, new Date(dueAt.getTime() - 1))).toBe(false);
        expect(isTaskOverdue("ACTIONABLE", dueAt, new Date(dueAt.getTime()))).toBe(true);
        expect(isTaskOverdue("ACTIONABLE", dueAt, new Date(dueAt.getTime() + 1))).toBe(true);
        expect(isTaskOverdue("ACTIONABLE", null, new Date(dueAt.getTime() + 1000))).toBe(false);

        for (const status of ["WAITING", "APPROVED", "REJECTED", "RETURNED", "CANCELLED"])
        {
            expect(isTaskOverdue(status, dueAt, new Date(dueAt.getTime() + 60_000))).toBe(false);
        }
    });
});
