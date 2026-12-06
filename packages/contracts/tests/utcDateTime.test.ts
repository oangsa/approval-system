import { expect, test } from "vitest";
import { utcDateTimeSchema } from "../src/utcDateTime";
import { approvalTaskSearchSchema, delegationSearchSchema, notificationSearchSchema, reportSearchSchema, requestSearchSchema } from "../src";

test.each([
    "2026-01-01T00:00Z",
    "2026-01-01T00:00:00Z",
    "2026-01-01T00:00:00.123456789Z",
    "2024-02-29T23:59Z",
])("preserves supported UTC precision without rewriting %s", (value) =>
{
    expect(utcDateTimeSchema.parse(value)).toBe(value);
    for (const [schema, name, condition] of [
        [reportSearchSchema, "createdAt", "GREATEROREQUAL"],
        [requestSearchSchema, "submittedAt", "EQUAL"],
        [approvalTaskSearchSchema, "dueAt", "EQUAL"],
        [notificationSearchSchema, "createdAt", "GREATEROREQUAL"],
        [delegationSearchSchema, "startsAt", "GREATEROREQUAL"],
    ] as const)
    {
        expect(schema.safeParse({ search: [{ name, condition, value }] }).success).toBe(true);
    }
});

test.each([
    "2026-02-29T00:00Z", "2026-04-31T00:00:00Z",
    "2026-01-01T24:00Z", "2026-01-01T00:60Z", "2026-01-01T00:00:60Z",
    "2026-01-01T00:00", "2026-01-01T00:00:00+07:00", "2026-01-01T00:00+00:00",
    "2026-01-01T00:00.1Z", "2026-01-01T00:00Z trailing",
])("continues to reject invalid or non-UTC input %s", (value) =>
{
    expect(utcDateTimeSchema.safeParse(value).success).toBe(false);
});
