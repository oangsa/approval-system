import { randomUUID } from "node:crypto";
import { exportJWK, generateKeyPair, SignJWT, UnsecuredJWT, createLocalJWKSet } from "jose";
import { describe, expect, test, vi } from "vitest";
import { slaProcessResultSchema } from "@workflow/contracts";
import { SlaService } from "../../src/Applications/Sla/SlaService";
import type { ISlaUnitOfWork } from "../../src/Domains/Sla/Ports";
import { SchedulerIdentityError } from "../../src/Domains/Sla/SchedulerIdentityError";
import { SchedulerIdentityVerifier } from "../../src/Infrastructures/Security/SchedulerIdentityVerifier";
import { createApplication } from "../../src/Presentations/createApplication";
import { errorResponse } from "../../src/Presentations/errors";
import { expectHttpError, identityHttpFixture } from "../helpers/identityHttp";

const AUDIENCE = "https://approval.example.run.app/internal/jobs/sla-process";
const SERVICE_ACCOUNT = "approval-sla-scheduler@cpe334-514311.iam.gserviceaccount.com";

async function createOidcHarness(now = new Date("2026-05-04T06:00:00.000Z"))
{
    const { publicKey, privateKey } = await generateKeyPair("RS256");
    const publicJwk = await exportJWK(publicKey);
    publicJwk.kid = "google-test-key-1";
    publicJwk.alg = "RS256";
    publicJwk.use = "sig";

    const otherPair = await generateKeyPair("RS256");
    const verifier = new SchedulerIdentityVerifier({
        audience: AUDIENCE,
        serviceAccountEmail: SERVICE_ACCOUNT,
        keyResolver: createLocalJWKSet({ keys: [publicJwk] }),
        now: () => now,
    });

    const selectCandidates = vi.fn().mockResolvedValue([]);
    const runTx = vi.fn();
    const unit: ISlaUnitOfWork = {
        SelectOverdueCandidates: selectCandidates,
        Run: runTx,
    };
    const slaService = new SlaService(unit, () => now);
    const processSpy = vi.spyOn(slaService, "ProcessDue");
    const fixture = identityHttpFixture();

    const app = createApplication(
        undefined,
        fixture.dependencies,
        undefined,
        undefined,
        undefined,
        undefined,
        undefined,
        undefined,
        undefined,
        { slaService, schedulerVerifier: verifier },
    );

    async function signOidc(
        claims: Record<string, unknown> = {},
        options: {
            key?: CryptoKey;
            issuer?: string;
            audience?: string;
            expSeconds?: number;
            kid?: string;
        } = {},
    ): Promise<string>
    {
        const issuedAt = Math.floor(now.getTime() / 1000) - 60;
        const exp = Math.floor(now.getTime() / 1000) + (options.expSeconds ?? 300);
        return new SignJWT({
            email: SERVICE_ACCOUNT,
            email_verified: true,
            ...claims,
        })
            .setProtectedHeader({ alg: "RS256", kid: options.kid ?? "google-test-key-1" })
            .setSubject("112233445566778899")
            .setIssuer(options.issuer ?? "https://accounts.google.com")
            .setAudience(options.audience ?? AUDIENCE)
            .setIssuedAt(issuedAt)
            .setExpirationTime(exp)
            .sign(options.key ?? privateKey);
    }

    return { app, fixture, slaService, processSpy, selectCandidates, runTx, signOidc, verifier, otherPrivateKey: otherPair.privateKey, now };
}

describe("SEC-15: POST /internal/jobs/sla-process OIDC machine authentication", () =>
{
    test("maps verifier identity failures to the existing HTTP error responses", async () =>
    {
        const harness = await createOidcHarness();
        const wrongAudience = await harness.signOidc({}, { audience: "https://other.example" });
        const unconfigured = new SchedulerIdentityVerifier({});
        const cases = [
            { operation: () => harness.verifier.Verify(null), identityCode: "INVALID_IDENTITY", statusCode: 401, code: "UNAUTHENTICATED", message: "Authentication required", error: "Unauthorized" },
            { operation: () => harness.verifier.Verify(`Bearer ${wrongAudience}`), identityCode: "DISALLOWED_IDENTITY", statusCode: 403, code: "FORBIDDEN", message: "Forbidden", error: "Forbidden" },
            { operation: () => unconfigured.Verify(null), identityCode: "IDENTITY_UNAVAILABLE", statusCode: 503, code: "SERVICE_UNAVAILABLE", message: "Service unavailable", error: "Service Unavailable" },
        ];

        for (const testCase of cases)
        {
            const failure = await testCase.operation().catch((error: unknown) => error);
            expect(failure).toBeInstanceOf(SchedulerIdentityError);
            expect(failure).toMatchObject({ code: testCase.identityCode });
            expect(errorResponse(failure, "UNKNOWN", "request-id")).toEqual({
                statusCode: testCase.statusCode,
                code: testCase.code,
                message: testCase.message,
                error: testCase.error,
                requestId: "request-id",
            });
        }
    });

    test("rejects missing, malformed, cookie, forged header, user JWT, and untrusted OIDC tokens without invoking SlaService", async () =>
    {
        const harness = await createOidcHarness();
        const userAccessJwt = await harness.fixture.tokens.Sign(
            harness.fixture.account.id,
            randomUUID(),
            0,
        );
        const unsignedToken = new UnsecuredJWT({
            sub: "112233445566778899",
            iss: "https://accounts.google.com",
            aud: AUDIENCE,
            email: SERVICE_ACCOUNT,
            email_verified: true,
        }).encode();
        const untrustedKeyToken = await harness.signOidc({}, { key: harness.otherPrivateKey });
        const expiredToken = await harness.signOidc({}, { expSeconds: -120 });
        const badIssuerToken = await harness.signOidc({}, { issuer: "https://evil.example.test" });

        const unauthenticatedCases: Array<{ name: string; headers: Record<string, string> }> = [
            { name: "missing authorization", headers: {} },
            { name: "basic auth scheme", headers: { authorization: "Basic dXNlcjpwYXNz" } },
            { name: "empty bearer", headers: { authorization: "Bearer " } },
            { name: "forged internal header", headers: { "x-internal": "true", "x-cloudscheduler": "true" } },
            { name: "cookie only", headers: { cookie: "refresh=session-token" } },
            { name: "application user/admin HS256 JWT", headers: { authorization: `Bearer ${userAccessJwt}` } },
            { name: "unsigned JWT alg=none", headers: { authorization: `Bearer ${unsignedToken}` } },
            { name: "OIDC signed with untrusted key", headers: { authorization: `Bearer ${untrustedKeyToken}` } },
            { name: "expired OIDC token", headers: { authorization: `Bearer ${expiredToken}` } },
            { name: "untrusted issuer", headers: { authorization: `Bearer ${badIssuerToken}` } },
        ];

        for (const testCase of unauthenticatedCases)
        {
            const response = await harness.app.handle(
                new Request("http://localhost/internal/jobs/sla-process", {
                    method: "POST",
                    headers: testCase.headers,
                }),
            );
            await expectHttpError(response, 401);
        }

        const wrongAudienceToken = await harness.signOidc({}, { audience: "https://other.run.app/internal/jobs/sla-process" });
        const wrongEmailToken = await harness.signOidc({ email: "other-sa@cpe334-514311.iam.gserviceaccount.com" });
        const unverifiedEmailToken = await harness.signOidc({ email_verified: false });

        for (const token of [wrongAudienceToken, wrongEmailToken, unverifiedEmailToken])
        {
            const response = await harness.app.handle(
                new Request("http://localhost/internal/jobs/sla-process", {
                    method: "POST",
                    headers: { authorization: `Bearer ${token}` },
                }),
            );
            await expectHttpError(response, 403);
        }

        expect(harness.processSpy).not.toHaveBeenCalled();
        expect(harness.selectCandidates).not.toHaveBeenCalled();
        expect(harness.runTx).not.toHaveBeenCalled();
    });

    test("fails closed with 503 when OIDC config is missing or JWKS fetch hits a transient outage", async () =>
    {
        const now = new Date("2026-05-04T06:00:00.000Z");
        const unconfiguredVerifier = new SchedulerIdentityVerifier({ now: () => now });
        const slaService = new SlaService({
            SelectOverdueCandidates: vi.fn().mockResolvedValue([]),
            Run: vi.fn(),
        }, () => now);
        const processSpy = vi.spyOn(slaService, "ProcessDue");
        const appUnconfigured = createApplication(undefined, undefined, undefined, undefined, undefined, undefined, undefined, undefined, undefined, {
            slaService,
            schedulerVerifier: unconfiguredVerifier,
        });

        const unconfiguredRes = await appUnconfigured.handle(
            new Request("http://localhost/internal/jobs/sla-process", {
                method: "POST",
                headers: { authorization: "Bearer anything" },
            }),
        );
        await expectHttpError(unconfiguredRes, 503);

        const outageVerifier = new SchedulerIdentityVerifier({
            audience: AUDIENCE,
            serviceAccountEmail: SERVICE_ACCOUNT,
            keyResolver: async () =>
            {
                throw new TypeError("fetch failed");
            },
            now: () => now,
        });
        const appOutage = createApplication(undefined, undefined, undefined, undefined, undefined, undefined, undefined, undefined, undefined, {
            slaService,
            schedulerVerifier: outageVerifier,
        });

        const harness = await createOidcHarness(now);
        const validJwt = await harness.signOidc();
        const outageRes = await appOutage.handle(
            new Request("http://localhost/internal/jobs/sla-process", {
                method: "POST",
                headers: { authorization: `Bearer ${validJwt}` },
            }),
        );
        await expectHttpError(outageRes, 503);
        expect(processSpy).not.toHaveBeenCalled();
    });

    test("accepts valid OIDC token (both Google issuer variants), enforces bounded batchSize, sets Cache-Control: no-store, and is not mounted under /api/v1", async () =>
    {
        const harness = await createOidcHarness();
        const token1 = await harness.signOidc({}, { issuer: "https://accounts.google.com" });
        const token2 = await harness.signOidc({}, { issuer: "accounts.google.com" });

        const emptyBodyRes = await harness.app.handle(
            new Request("http://localhost/internal/jobs/sla-process", {
                method: "POST",
                headers: { authorization: `Bearer ${token1}` },
            }),
        );
        expect(emptyBodyRes.status).toBe(200);
        expect(emptyBodyRes.headers.get("cache-control")).toBe("no-store");
        expect(slaProcessResultSchema.parse(await emptyBodyRes.json())).toEqual({
            processedCount: 0,
            reminderCount: 0,
            escalationCount: 0,
        });
        expect(harness.selectCandidates).toHaveBeenLastCalledWith(harness.now, 100);

        const boundedRes = await harness.app.handle(
            new Request("http://localhost/internal/jobs/sla-process", {
                method: "POST",
                headers: { authorization: `Bearer ${token2}`, "content-type": "application/json" },
                body: JSON.stringify({ batchSize: 42 }),
            }),
        );
        expect(boundedRes.status).toBe(200);
        expect(boundedRes.headers.get("cache-control")).toBe("no-store");
        expect(harness.selectCandidates).toHaveBeenLastCalledWith(harness.now, 42);

        const badJsonRes = await harness.app.handle(
            new Request("http://localhost/internal/jobs/sla-process", {
                method: "POST",
                headers: { authorization: `Bearer ${token1}`, "content-type": "application/json" },
                body: "{bad",
            }),
        );
        await expectHttpError(badJsonRes, 400);

        for (const invalidBody of [{ batchSize: 0 }, { batchSize: 501 }, { batchSize: 1.5 }, { batchSize: 10, extra: true }])
        {
            const invalidRes = await harness.app.handle(
                new Request("http://localhost/internal/jobs/sla-process", {
                    method: "POST",
                    headers: { authorization: `Bearer ${token1}`, "content-type": "application/json" },
                    body: JSON.stringify(invalidBody),
                }),
            );
            await expectHttpError(invalidRes, 422);
        }

        const mountedUnderApiRes = await harness.app.handle(
            new Request("http://localhost/api/v1/internal/jobs/sla-process", {
                method: "POST",
                headers: { authorization: `Bearer ${token1}` },
            }),
        );
        await expectHttpError(mountedUnderApiRes, 404);
    });
});
