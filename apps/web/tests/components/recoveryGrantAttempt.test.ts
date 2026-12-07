import { beforeEach, expect, test, vi } from "vitest";
import { RecoveryGrantAttempt } from "../../app/services/adminAccountService";
import { adminAccountApi } from "../../app/api/adminAccounts";
vi.mock("../../app/api/adminAccounts", () => ({ adminAccountApi: { grant: vi.fn() } }));
beforeEach(() => vi.resetAllMocks());
test("an ambiguous grant retry keeps the original normalized payload and key", async () =>
{
    const attempt = new RecoveryGrantAttempt();
    const input = { verificationAttestation: "Synthetic independently verified claimant", reason: "Synthetic recovery", expectedVersion: 2 };
    vi.mocked(adminAccountApi.grant).mockRejectedValueOnce(new Error("Synthetic connection interruption")).mockResolvedValueOnce({ grantId: "synthetic-grant", expiresAt: "2030-01-01T00:00:00Z", oneTimeCode: null });
    await expect(attempt.Issue("synthetic-user", input, 1)).rejects.toThrow("Synthetic connection interruption");
    await attempt.Issue("synthetic-user", { ...input, expectedVersion: 9 }, 1);
    const [first, retry] = vi.mocked(adminAccountApi.grant).mock.calls;
    expect(first![1]).toEqual(input);
    expect(retry).toEqual(first);
    expect(first![2]).toMatch(/^[0-9a-f-]{36}$/);
});
test("account generation, target and deliberate new attempt each create a new operation", async () =>
{
    const attempt = new RecoveryGrantAttempt();
    const input = { verificationAttestation: "Synthetic verified claimant", reason: "Synthetic recovery", expectedVersion: 2 };
    await attempt.Issue("synthetic-user", input, 1);
    await attempt.Issue("synthetic-user", input, 2);
    await attempt.Issue("another-synthetic-user", input, 2);
    await new RecoveryGrantAttempt().Issue("another-synthetic-user", input, 2);
    const calls = vi.mocked(adminAccountApi.grant).mock.calls;
    expect(new Set(calls.map((call) => call[2])).size).toBe(4);
    expect(calls.map((call) => call[3])).toEqual([1, 2, 2, 2]);
});
