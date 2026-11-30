import { expect, test } from "vitest";
import { assertDelegation, delegationDto } from "../../src/Domains/Assignments/AssignmentRules";
const originalReviewerId = "10000000-0000-4000-8000-000000000001", delegateUserId = "10000000-0000-4000-8000-000000000002";
const record = { id: "10000000-0000-4000-8000-000000000003", originalReviewerId, delegateUserId, startsAt: new Date("2026-11-30T00:00:00Z"), endsAt: new Date("2026-12-01T00:00:00Z"), taskIds: null, revokedAt: null, version: 0 };
test("RDB-UT-01 UTC start inclusive/end exclusive; revoke overrides derived status", () =>
{
    expect(delegationDto(record, new Date("2026-11-29T23:59:59Z")).status).toBe("SCHEDULED");
    expect(delegationDto(record, record.startsAt).status).toBe("ACTIVE");
    expect(delegationDto(record, record.endsAt).status).toBe("EXPIRED");
    expect(delegationDto({ ...record, revokedAt: record.startsAt }, record.startsAt).status).toBe("REVOKED");
    expect(delegationDto(record).scope.taskIds).toEqual([]);
});
test("RDB-UT-01 a dynamic future grant cannot authorize self, foreign scopes or requester-owned slots", () =>
{
    const body = { delegateUserId, startsAt: record.startsAt.toISOString(), endsAt: record.endsAt.toISOString(), scope: {} };
    expect(() => assertDelegation(body, originalReviewerId, true, [], record.startsAt)).not.toThrow();
    for (const slots of [[{ id: record.id, reviewerId: delegateUserId, requesterId: record.id }], [{ id: record.id, reviewerId: originalReviewerId, requesterId: delegateUserId }]]) expect(() => assertDelegation(body, originalReviewerId, true, slots, record.startsAt)).toThrow("ASSIGNMENT_NOT_ELIGIBLE");
    expect(() => assertDelegation(body, originalReviewerId, false, [], record.startsAt)).toThrow("ASSIGNMENT_NOT_ELIGIBLE");
    expect(() => assertDelegation(body, originalReviewerId, true, [], record.endsAt)).toThrow("VALIDATION_ERROR");
});
