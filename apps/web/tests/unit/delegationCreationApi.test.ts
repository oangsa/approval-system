import { expect, test, vi } from "vitest";
import { reviewerManagementApi } from "../../app/api/reviewerManagement";
import { httpFor } from "../../app/api/http";
vi.mock("../../app/api/http", () => ({ httpFor: vi.fn(), httpPageFor: vi.fn() }));
test("delegation transport forwards the operation key, body and session generation", async () =>
{
    const body = { delegateUserId: "10000000-0000-4000-8000-000000000002", startsAt: "2099-12-01T02:30:00.000Z", endsAt: "2099-12-02T02:30:00.000Z", scope: {} };
    const key = "10000000-0000-4000-8000-000000000003";
    await reviewerManagementApi.create(body, key, 7);
    expect(httpFor).toHaveBeenCalledWith("/v1/delegations", expect.anything(), { method: "POST", body, headers: { "Idempotency-Key": key }, generation: 7 });
});
