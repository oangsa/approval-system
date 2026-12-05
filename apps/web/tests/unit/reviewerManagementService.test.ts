import { beforeEach, expect, test, vi } from "vitest";
import { reviewerManagementApi } from "../../app/api/reviewerManagement";
import { bangkokInputToUtc, ReviewerMutationAttempt } from "../../app/services/reviewerManagementService";
import { buildAdminTaskQuery } from "../../app/modules/admin/escalations/adminTaskQuery";
vi.mock("../../app/api/reviewerManagement", () => ({ reviewerManagementApi: { bulk: vi.fn(), reassign: vi.fn() } }));
beforeEach(() => vi.clearAllMocks());
const id = "10000000-0000-4000-8000-000000000001";
test("mutation attempts retain keys for ambiguous retries but isolate changed payloads and accounts", async () =>
{
    const attempt = new ReviewerMutationAttempt(), body = { items: [{ taskId: id, decision: "APPROVE", expectedVersion: 0 }] };
    await attempt.Bulk(body, 1); await attempt.Bulk(body, 1); await attempt.Bulk(body, 2);
    const calls = vi.mocked(reviewerManagementApi.bulk).mock.calls;
    expect(calls[0]![1]).toBe(calls[1]![1]); expect(calls[0]![1]).not.toBe(calls[2]![1]);
    await attempt.Reassign(id, { reviewerId: id, reason: "Absence", expectedVersion: 0 }, 2);
    expect(reviewerManagementApi.reassign).toHaveBeenCalledOnce();
});
test("Bangkok input converts to UTC and routing query rejects unknown/invalid permissions and filters", () =>
{
    expect(bangkokInputToUtc("2026-12-01T09:30")).toBe("2026-12-01T02:30:00.000Z");
    expect(buildAdminTaskQuery(new URLSearchParams("status=WAITING&stage=2&dueFrom=2026-12-01T09:30"))).toMatchObject({ search: [{ name: "status", condition: "EQUAL", value: "WAITING" }, { name: "stageNumber", condition: "EQUAL", value: 2 }, { name: "dueAt", condition: "GREATEROREQUAL", value: "2026-12-01T02:30:00.000Z" }] });
    expect(buildAdminTaskQuery(new URLSearchParams(`taskId=${id}`))).toMatchObject({ pageNumber: 1, search: [], orderBy: "dueAt asc" });
    for (const query of ["title=secret", "status=APPROVED", "stage=1&stage=2", "overdue=yes", "reviewer=not-a-uuid", "taskId=not-a-uuid", "dueFrom=broken"]) expect(() => buildAdminTaskQuery(new URLSearchParams(query))).toThrow();
});
