import { http as mockHttp, HttpResponse, delay } from "msw";
import { expect, test, vi } from "vitest";
import { healthResponseSchema } from "@workflow/contracts";
import { http, httpBinary, httpBinaryDownload, refreshAccessToken } from "../../app/api/http";
import { exportPdf } from "../../app/api/reporting";
import { requestApi } from "../../app/api/requests";
import { isApiFailure } from "../../app/api/errors";
import { beginSession, currentGeneration, endSession, readAccessToken, subscribeInvalidation } from "../../app/api/tokenStore";
import { server } from "../helpers/server";
import { parseContentDispositionFileName, triggerBrowserDownload } from "../../app/lib/download";

const endpoint = "http://localhost/api/health";
const refreshEndpoint = "http://localhost/api/v1/auth/refresh";
const unauthorized = { statusCode: 401, code: "UNAUTHENTICATED", message: "Authentication required", error: "Unauthorized", requestId: "3f1a2b3c-4d5e-4f70-8192-a3b4c5d6e7f8" };

function stubBase(): void
{
    vi.stubEnv("VITE_API_BASE_URL", "http://localhost/api");
}

test("transport resolves the configured base URL and sends cookies", async () =>
{
    stubBase();
    server.use(mockHttp.get(endpoint, ({ request }) =>
    {
        expect(request.credentials).toBe("include");
        return HttpResponse.json({ status: "ok" });
    }));
    expect(healthResponseSchema.parse(await http("/health"))).toEqual({ status: "ok" });
});

test("transport rejects HTTP errors with the frozen envelope fields", async () =>
{
    stubBase();
    server.use(mockHttp.get(endpoint, () => HttpResponse.json(
        { statusCode: 503, code: "SERVICE_UNAVAILABLE", message: "Service unavailable", error: "Service Unavailable", requestId: "3f1a2b3c-4d5e-4f70-8192-a3b4c5d6e7f8" },
        { status: 503 },
    )));
    const failure = await http("/health").catch((error: unknown) => error);
    expect(isApiFailure(failure)).toBe(true);
    if (!isApiFailure(failure)) throw new Error("expected ApiFailure");
    expect(failure.status).toBe(503);
    expect(failure.code).toBe("SERVICE_UNAVAILABLE");
    expect(failure.requestId).toBe("3f1a2b3c-4d5e-4f70-8192-a3b4c5d6e7f8");
});

test("transport accepts an empty successful response", async () =>
{
    stubBase();
    server.use(mockHttp.get(endpoint, () => new HttpResponse(null, { status: 204 })));
    await expect(http("/health")).resolves.toBeUndefined();
});

test("transport injects the in-memory access token and never touches web storage", async () =>
{
    stubBase();
    beginSession("memory-token");
    server.use(mockHttp.get(endpoint, ({ request }) =>
    {
        expect(request.headers.get("authorization")).toBe("Bearer memory-token");
        return HttpResponse.json({ status: "ok" });
    }));
    await http("/health");
    expect(localStorage.length).toBe(0);
    expect(sessionStorage.length).toBe(0);
    expect(readAccessToken()?.token).toBe("memory-token");
    endSession();
});

test("concurrent 401 responses share a single in-flight refresh", async () =>
{
    stubBase();
    beginSession("stale");
    const generation = currentGeneration();
    let refreshCalls = 0;
    server.use(
            mockHttp.get(endpoint, ({ request }) =>
                request.headers.get("authorization") === "Bearer fresh"
                    ? HttpResponse.json({ status: "ok" })
                    : HttpResponse.json(unauthorized, { status: 401 })),
            mockHttp.post(refreshEndpoint, async () =>
            {
                refreshCalls += 1;
                await delay(20);
                return HttpResponse.json({ accessToken: "fresh" });
            }),
        );

    const results = await Promise.all([http("/health"), http("/health"), http("/health")]);
    expect(refreshCalls).toBe(1);
    expect(results).toEqual([{ status: "ok" }, { status: "ok" }, { status: "ok" }]);
    expect(readAccessToken()).toEqual({ token: "fresh", generation });
    endSession();
});

test("a request is retried at most once and a second 401 surfaces as an authentication failure", async () =>
{
    stubBase();
    beginSession("stale");
    const generation = currentGeneration();
    let invalidations = 0;
    const unsubscribe = subscribeInvalidation(() =>
{
 invalidations += 1;
});
    let protectedCalls = 0;
    let refreshCalls = 0;
    server.use(
        mockHttp.get(endpoint, () =>
        {
            protectedCalls += 1;
            return HttpResponse.json(unauthorized, { status: 401 });
        }),
        mockHttp.post(refreshEndpoint, () =>
        {
            refreshCalls += 1;
            return HttpResponse.json({ accessToken: "still-stale" });
        }),
    );

    try
    {
        const failure = await http("/health").catch((error: unknown) => error);
        expect(isApiFailure(failure)).toBe(true);
        if (!isApiFailure(failure)) throw new Error("expected ApiFailure");
        expect(failure.status).toBe(401);
        expect(protectedCalls).toBe(2);
        expect(refreshCalls).toBe(1);
        expect(readAccessToken()).toBeNull();
        expect(currentGeneration()).toBe(generation + 1);
        expect(invalidations).toBe(1);
    }
    finally
{
 unsubscribe(); endSession();
}
});

test("a failed refresh leaves the original 401 and installs no token", async () =>
{
    stubBase();
    beginSession("stale");
    server.use(
        mockHttp.get(endpoint, () => new HttpResponse(null, { status: 401 })),
        mockHttp.post(refreshEndpoint, () => new HttpResponse(null, { status: 401 })),
    );
    const failure = await http("/health").catch((error: unknown) => error);
    expect(isApiFailure(failure)).toBe(true);
    expect(readAccessToken()).toBeNull();
    endSession();
});

test("ending the session discards a response from the previous identity generation", async () =>
{
    stubBase();
    beginSession("stale");
    server.use(mockHttp.get(endpoint, async () =>
    {
        await delay(30);
        return HttpResponse.json({ status: "ok" });
    }));

    const pending = http("/health").catch((error: unknown) => error);
    endSession();
    expect(readAccessToken()).toBeNull();

    const failure = await pending;
    expect(isApiFailure(failure)).toBe(true);
    if (!isApiFailure(failure)) throw new Error("expected ApiFailure");
    expect(failure.kind).toBe("network");
    expect(readAccessToken()).toBeNull();
});

test("a stale generation never installs a refreshed token over a newer session", async () =>
{
    stubBase();
    beginSession("token-a");
    const staleGeneration = currentGeneration();
    server.use(mockHttp.post(refreshEndpoint, () => HttpResponse.json({ accessToken: "token-b" })));
    const staleRefresh = refreshAccessToken(staleGeneration);
    endSession();
    beginSession("token-c");
    await expect(staleRefresh).resolves.toBe(false);
    expect(readAccessToken()?.token).toBe("token-c");
    endSession();
});

test("network failures are reported as transport failures, not HTTP failures", async () =>
{
    stubBase();
    server.use(mockHttp.get(endpoint, () => HttpResponse.error()));
    const failure = await http("/health").catch((error: unknown) => error);
    expect(isApiFailure(failure)).toBe(true);
    if (!isApiFailure(failure)) throw new Error("expected ApiFailure");
    expect(failure.kind).toBe("network");
});

test("public login 401 never refreshes or retries", async () =>
{
    stubBase();
    endSession();
    let loginCalls = 0;
    let refreshCalls = 0;
    server.use(
        mockHttp.post("http://localhost/api/v1/auth/login", () =>
{
 loginCalls += 1; return new HttpResponse(null, { status: 401 });
}),
        mockHttp.post(refreshEndpoint, () =>
{
 refreshCalls += 1; return HttpResponse.json({ accessToken: "old" });
}),
    );
    await expect(http("/v1/auth/login", { method: "POST", body: {} })).rejects.toBeDefined();
    expect(loginCalls).toBe(1);
    expect(refreshCalls).toBe(0);
    expect(readAccessToken()).toBeNull();
});

test("response body arriving after identity replacement is rejected", async () =>
{
    stubBase();
    beginSession("token-a");
    let release!: (value: string) => void;
    let started!: () => void;
    const bodyStarted = new Promise<void>((resolve) =>
{
 started = resolve;
});
    const body = new Promise<string>((resolve) =>
{
 release = resolve;
});
    vi.spyOn(globalThis, "fetch").mockResolvedValueOnce({ ok: true, status: 200, text: () =>
{
 started(); return body;
} } as Response);
    const pending = http("/health");
    await bodyStarted;
    endSession();
    beginSession("token-b");
    release('{"status":"ok"}');
    await expect(pending).rejects.toBeDefined();
    expect(readAccessToken()?.token).toBe("token-b");
    vi.restoreAllMocks();
    endSession();
});


test.each(["401", "503", "network", "malformed200"])("terminal refresh %s clears identity without retry", async (kind) =>
{
    stubBase();
    beginSession("stale");
    let protectedCalls = 0;
    let refreshCalls = 0;
    server.use(
        mockHttp.get(endpoint, () =>
{
 protectedCalls += 1; return new HttpResponse(null, { status: 401 });
}),
        mockHttp.post(refreshEndpoint, () =>
        {
            refreshCalls += 1;
            if (kind === "network") return HttpResponse.error();
            if (kind === "malformed200") return HttpResponse.json({ accessToken: 42 });
            return new HttpResponse(null, { status: Number(kind) });
        }),
    );
    await expect(http("/health")).rejects.toBeDefined();
    expect(protectedCalls).toBe(1);
    expect(refreshCalls).toBe(1);
    expect(readAccessToken()).toBeNull();
    endSession();
});

test.each(["403", "503", "network"])("ordinary protected %s preserves identity", async (kind) =>
{
    stubBase();
    beginSession("current");
    const generation = currentGeneration();
    let calls = 0;
    let refreshCalls = 0;
    server.use(
        mockHttp.get(endpoint, () =>
{
 calls += 1; return kind === "network" ? HttpResponse.error() : new HttpResponse(null, { status: Number(kind) });
}),
        mockHttp.post(refreshEndpoint, () =>
{
 refreshCalls += 1; return HttpResponse.json({ accessToken: "wrong" });
}),
    );
    await expect(http("/health")).rejects.toBeDefined();
    expect(calls).toBe(1);
    expect(refreshCalls).toBe(0);
    expect(readAccessToken()).toEqual({ token: "current", generation });
    expect(currentGeneration()).toBe(generation);
    endSession();
});

test("public 401 without bearer and authenticated auth endpoint 401 do not refresh", async () =>
{
    stubBase();
    endSession();
    let publicCalls = 0;
    let authCalls = 0;
    let refreshCalls = 0;
    server.use(
        mockHttp.get(endpoint, () =>
{
 publicCalls += 1; return new HttpResponse(null, { status: 401 });
}),
        mockHttp.post("http://localhost/api/v1/auth/logout", () =>
{
 authCalls += 1; return new HttpResponse(null, { status: 401 });
}),
        mockHttp.post(refreshEndpoint, () =>
{
 refreshCalls += 1; return HttpResponse.json({ accessToken: "wrong" });
}),
    );
    await expect(http("/health")).rejects.toBeDefined();
    beginSession("current");
    await expect(http("/v1/auth/logout", { method: "POST" })).rejects.toBeDefined();
    expect([publicCalls, authCalls, refreshCalls]).toEqual([1, 1, 0]);
    expect(readAccessToken()?.token).toBe("current");
    endSession();
});

test("late error body cancels after identity replacement", async () =>
{
    stubBase();
    beginSession("a");
    let release!: (value: string) => void;
    let entered!: () => void;
    const body = new Promise<string>((resolve) =>
{
 release = resolve;
});
    const started = new Promise<void>((resolve) =>
{
 entered = resolve;
});
    const spy = vi.spyOn(globalThis, "fetch").mockResolvedValueOnce({ ok: false, status: 503, text: () =>
{
 entered(); return body;
} } as Response);
    try
    {
        const pending = http("/health").catch((error: unknown) => error);
        await started;
        beginSession("b");
        release("{}");
        const failure = await pending;
        expect(isApiFailure(failure)).toBe(true);
        if (!isApiFailure(failure)) throw new Error("expected ApiFailure");
        expect(failure.message).toBe("Request cancelled");
        expect(readAccessToken()?.token).toBe("b");
    }
    finally
{
 spy.mockRestore(); endSession();
}
});

test("refresh ownership remains single-flight for the replacement generation", async () =>
{
    stubBase();
    beginSession("a");
    const generationA = currentGeneration();
    let releaseA!: () => void;
    let releaseB!: () => void;
    let enterA!: () => void;
    let enterB!: () => void;
    const gateA = new Promise<void>((resolve) =>
{
 releaseA = resolve;
});
    const gateB = new Promise<void>((resolve) =>
{
 releaseB = resolve;
});
    const startedA = new Promise<void>((resolve) =>
{
 enterA = resolve;
});
    const startedB = new Promise<void>((resolve) =>
{
 enterB = resolve;
});
    let calls = 0;
    server.use(mockHttp.post(refreshEndpoint, async () =>
    {
        calls += 1;
        if (calls === 1)
{
 enterA(); await gateA; return HttpResponse.json({ accessToken: "refreshed-a" });
}
        enterB(); await gateB; return HttpResponse.json({ accessToken: "refreshed-b" });
    }));
    const a = refreshAccessToken(generationA);
    await startedA;
    beginSession("b");
    const generationB = currentGeneration();
    const b1 = refreshAccessToken(generationB);
    const b2 = refreshAccessToken(generationB);
    releaseA();
    expect(await a).toBe(false);
    await startedB;
    expect(readAccessToken()).toEqual({ token: "b", generation: generationB });
    const b3 = refreshAccessToken(generationB);
    expect(b1).toBe(b2);
    expect(b1).toBe(b3);
    releaseB();
    expect(await Promise.all([b1, b2, b3])).toEqual([true, true, true]);
    expect(calls).toBe(2);
    expect(readAccessToken()).toEqual({ token: "refreshed-b", generation: generationB });
    endSession();
});

const binaryEndpoint = "http://localhost/api/v1/reports/requests/pdf";

async function readBlobBytes(blob: Blob): Promise<Uint8Array>
{
    if (typeof blob.arrayBuffer === "function")
    {
        return new Uint8Array(await blob.arrayBuffer());
    }
    return new Promise((resolve, reject) =>
    {
        const reader = new FileReader();
        reader.onload = () => resolve(new Uint8Array(reader.result as ArrayBuffer));
        reader.onerror = () => reject(reader.error ?? new Error("Failed to read Blob"));
        reader.readAsArrayBuffer(blob);
    });
}

test("BIN-01 httpBinary preserves raw binary bytes without JSON or UTF-8 corruption", async () =>
{
    stubBase();
    beginSession("binary-token");
    const rawPdfBytes = new Uint8Array([0x25, 0x50, 0x44, 0x46, 0x2d, 0x31, 0x2e, 0x34, 0x0a, 0x25, 0xe2, 0xe3, 0xcf, 0xd3, 0x00, 0xff]);
    server.use(mockHttp.post(binaryEndpoint, ({ request }) =>
    {
        expect(request.credentials).toBe("include");
        expect(request.headers.get("authorization")).toBe("Bearer binary-token");
        expect(request.headers.get("accept")).toBe("application/pdf");
        return new HttpResponse(rawPdfBytes, {
            status: 200,
            headers: {
                "Content-Type": "application/pdf",
                "Content-Disposition": 'attachment; filename="requests-report-status-page-1.pdf"',
                "X-Request-Id": "11111111-1111-4111-8111-111111111111",
            },
        });
    }));

    const result = await httpBinary("/v1/reports/requests/pdf", {
        method: "POST",
        body: { dimension: "STATUS" },
        expectedContentType: "application/pdf",
        accept: "application/pdf",
        fallbackFileName: "fallback.pdf",
    });

    const received = await readBlobBytes(result.blob);
    expect(received).toEqual(rawPdfBytes);
    expect(result.fileName).toBe("requests-report-status-page-1.pdf");
    expect(result.contentType).toBe("application/pdf");
    expect(result.requestId).toBe("11111111-1111-4111-8111-111111111111");
    endSession();
});

test("BIN-02 httpBinary refreshes once on 401 and stops after a single retry", async () =>
{
    stubBase();
    beginSession("stale-pdf");
    const pdfBytes = new Uint8Array([0x25, 0x50, 0x44, 0x46, 0x2d]);
    let refreshCalls = 0;
    let protectedCalls = 0;
    server.use(
        mockHttp.post(binaryEndpoint, ({ request }) =>
        {
            protectedCalls += 1;
            if (request.headers.get("authorization") === "Bearer fresh-pdf")
            {
                return new HttpResponse(pdfBytes, {
                    status: 200,
                    headers: { "Content-Type": "application/pdf" },
                });
            }
            return HttpResponse.json(unauthorized, { status: 401 });
        }),
        mockHttp.post(refreshEndpoint, () =>
        {
            refreshCalls += 1;
            return HttpResponse.json({ accessToken: "fresh-pdf" });
        }),
    );

    const result = await httpBinary("/v1/reports/requests/pdf", {
        method: "POST",
        body: { dimension: "STATUS" },
        expectedContentType: "application/pdf",
    });

    expect(protectedCalls).toBe(2);
    expect(refreshCalls).toBe(1);
    expect(await readBlobBytes(result.blob)).toEqual(pdfBytes);

    let secondProtectedCalls = 0;
    let secondRefreshCalls = 0;
    server.use(
        mockHttp.post(binaryEndpoint, () =>
        {
            secondProtectedCalls += 1;
            return HttpResponse.json(unauthorized, { status: 401 });
        }),
        mockHttp.post(refreshEndpoint, () =>
        {
            secondRefreshCalls += 1;
            return HttpResponse.json({ accessToken: "still-bad" });
        }),
    );

    const failure = await httpBinary("/v1/reports/requests/pdf", {
        method: "POST",
        body: { dimension: "STATUS" },
        expectedContentType: "application/pdf",
    }).catch((error: unknown) => error);

    expect(isApiFailure(failure)).toBe(true);
    if (!isApiFailure(failure)) throw new Error("expected ApiFailure");
    expect(failure.status).toBe(401);
    expect(secondProtectedCalls).toBe(2);
    expect(secondRefreshCalls).toBe(1);
    expect(readAccessToken()).toBeNull();
    endSession();
});

test("BIN-03 failed refresh after binary 401 surfaces ApiFailure and triggers no download", async () =>
{
    stubBase();
    beginSession("stale-pdf");
    const createObjectUrl = vi.spyOn(URL, "createObjectURL");
    const anchorClick = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => undefined);

    server.use(
        mockHttp.post(binaryEndpoint, () => HttpResponse.json(unauthorized, { status: 401 })),
        mockHttp.post(refreshEndpoint, () => HttpResponse.json(unauthorized, { status: 401 })),
    );

    const failure = await httpBinaryDownload("/v1/reports/requests/pdf", {
        method: "POST",
        body: { dimension: "STATUS" },
        expectedContentType: "application/pdf",
    }).catch((error: unknown) => error);

    expect(isApiFailure(failure)).toBe(true);
    if (!isApiFailure(failure)) throw new Error("expected ApiFailure");
    expect(failure.status).toBe(401);
    expect(failure.requestId).toBe(unauthorized.requestId);
    expect(createObjectUrl).not.toHaveBeenCalled();
    expect(anchorClick).not.toHaveBeenCalled();
    expect(readAccessToken()).toBeNull();
    endSession();
});

test("BIN-04 rejects 200 HTML or JSON responses when PDF is expected and parses non-2xx JSON error envelopes", async () =>
{
    stubBase();
    beginSession("pdf-token");
    const createObjectUrl = vi.spyOn(URL, "createObjectURL");
    const anchorClick = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => undefined);

    server.use(
        mockHttp.post(binaryEndpoint, () => new HttpResponse("<html><body>Login</body></html>", {
            status: 200,
            headers: {
                "Content-Type": "text/html; charset=utf-8",
                "X-Request-Id": "22222222-2222-4222-8222-222222222222",
            },
        })),
    );

    const htmlFailure = await httpBinaryDownload("/v1/reports/requests/pdf", {
        method: "POST",
        body: { dimension: "STATUS" },
        expectedContentType: "application/pdf",
    }).catch((error: unknown) => error);

    expect(isApiFailure(htmlFailure)).toBe(true);
    if (!isApiFailure(htmlFailure)) throw new Error("expected ApiFailure");
    expect(htmlFailure.kind).toBe("malformed");
    expect(htmlFailure.code).toBe("INVALID_BINARY_RESPONSE");
    expect(htmlFailure.requestId).toBe("22222222-2222-4222-8222-222222222222");

    server.use(
        mockHttp.post(binaryEndpoint, () => HttpResponse.json({ status: "wrong" }, { status: 200 })),
    );

    const json200Failure = await httpBinaryDownload("/v1/reports/requests/pdf", {
        method: "POST",
        body: { dimension: "STATUS" },
        expectedContentType: "application/pdf",
    }).catch((error: unknown) => error);

    expect(isApiFailure(json200Failure)).toBe(true);
    if (!isApiFailure(json200Failure)) throw new Error("expected ApiFailure");
    expect(json200Failure.kind).toBe("malformed");

    server.use(
        mockHttp.post(binaryEndpoint, () => HttpResponse.json(
            {
                statusCode: 422,
                code: "VALIDATION_ERROR",
                message: "Invalid date range",
                error: "Unprocessable Entity",
                requestId: "33333333-3333-4333-8333-333333333333",
                details: [{ field: "search", code: "INVALID_RANGE", message: "Start after end" }],
            },
            { status: 422 },
        )),
    );

    const httpError = await httpBinaryDownload("/v1/reports/requests/pdf", {
        method: "POST",
        body: { dimension: "STATUS" },
        expectedContentType: "application/pdf",
    }).catch((error: unknown) => error);

    expect(isApiFailure(httpError)).toBe(true);
    if (!isApiFailure(httpError)) throw new Error("expected ApiFailure");
    expect(httpError.kind).toBe("http");
    expect(httpError.status).toBe(422);
    expect(httpError.code).toBe("VALIDATION_ERROR");
    expect(httpError.message).toBe("Invalid date range");
    expect(httpError.requestId).toBe("33333333-3333-4333-8333-333333333333");
    expect(httpError.details).toHaveLength(1);
    expect(createObjectUrl).not.toHaveBeenCalled();
    expect(anchorClick).not.toHaveBeenCalled();
    endSession();
});

test("BIN-05 sanitizes unsafe Content-Disposition filenames and falls back safely", () =>
{
    expect(parseContentDispositionFileName('attachment; filename="../../etc/secret.pdf"', "request-report.pdf")).toBe("secret.pdf");
    expect(parseContentDispositionFileName("attachment; filename=\"..\\..\\evil\u0007name.pdf\"", "request-report.pdf")).toBe("evilname.pdf");
    expect(parseContentDispositionFileName('attachment; filename="...hidden:bad*?.pdf"', "request-report.pdf")).toBe("hiddenbad.pdf");
    expect(parseContentDispositionFileName('attachment; filename="..."', "request-report.pdf")).toBe("request-report.pdf");
    expect(parseContentDispositionFileName('attachment; filename="CON.pdf"', "request-report.pdf")).toBe("request-report.pdf");
    expect(parseContentDispositionFileName("attachment; filename*=UTF-8''%2E%2E%2F..%2F%E0%B8%A3%E0%B8%B2%E0%B8%A2%E0%B8%87%E0%B8%B2%E0%B8%99%3A1.pdf", "request-report.pdf")).toBe("รายงาน1.pdf");
    expect(parseContentDispositionFileName("attachment; filename*=UTF-8''%ZZinvalid", "fallback-report.pdf")).toBe("fallback-report.pdf");
});

test("BIN-06 aborting binary download triggers no object URL or anchor click", async () =>
{
    stubBase();
    beginSession("pdf-token");
    const createObjectUrl = vi.spyOn(URL, "createObjectURL");
    const anchorClick = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => undefined);

    const controller = new AbortController();
    server.use(mockHttp.post(binaryEndpoint, async () =>
    {
        await delay(50);
        return new HttpResponse(new Uint8Array([0x25, 0x50, 0x44, 0x46]), {
            status: 200,
            headers: { "Content-Type": "application/pdf" },
        });
    }));

    const pending = httpBinaryDownload("/v1/reports/requests/pdf", {
        method: "POST",
        body: { dimension: "STATUS" },
        expectedContentType: "application/pdf",
        signal: controller.signal,
    }).catch((error: unknown) => error);

    controller.abort();
    const failure = await pending;

    expect(isApiFailure(failure)).toBe(true);
    if (!isApiFailure(failure)) throw new Error("expected ApiFailure");
    expect(failure.kind).toBe("network");
    expect(failure.message).toBe("Request cancelled");
    expect(createObjectUrl).not.toHaveBeenCalled();
    expect(anchorClick).not.toHaveBeenCalled();
    endSession();
});

test("BIN-07 changing session generation during binary download discards bytes without saving", async () =>
{
    stubBase();
    beginSession("user-a");
    const generationA = currentGeneration();
    const createObjectUrl = vi.spyOn(URL, "createObjectURL");
    const anchorClick = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => undefined);

    let entered!: () => void;
    let release!: (value: Blob) => void;
    const blobStarted = new Promise<void>((resolve) =>
    {
        entered = resolve;
    });
    const blobPromise = new Promise<Blob>((resolve) =>
    {
        release = resolve;
    });

    const fetchSpy = vi.spyOn(globalThis, "fetch").mockResolvedValueOnce({
        ok: true,
        status: 200,
        headers: new Headers({
            "Content-Type": "application/pdf",
            "Content-Disposition": 'attachment; filename="user-a-secret.pdf"',
        }),
        blob: () =>
        {
            entered();
            return blobPromise;
        },
    } as Response);

    try
    {
        const pending = httpBinaryDownload("/v1/reports/requests/pdf", {
            method: "POST",
            body: { dimension: "STATUS" },
            generation: generationA,
            expectedContentType: "application/pdf",
        }).catch((error: unknown) => error);

        await blobStarted;
        beginSession("user-b");
        release(new Blob([new Uint8Array([0x25, 0x50, 0x44, 0x46])], { type: "application/pdf" }));

        const failure = await pending;
        expect(isApiFailure(failure)).toBe(true);
        if (!isApiFailure(failure)) throw new Error("expected ApiFailure");
        expect(failure.message).toBe("Request cancelled");
        expect(createObjectUrl).not.toHaveBeenCalled();
        expect(anchorClick).not.toHaveBeenCalled();
        expect(readAccessToken()?.token).toBe("user-b");
    }
    finally
    {
        fetchSpy.mockRestore();
        endSession();
    }
});

test("BIN-08 triggerBrowserDownload always revokes object URL on success and when anchor click throws", () =>
{
    const createObjectUrl = vi.spyOn(URL, "createObjectURL").mockReturnValue("blob:http://localhost/pdf-obj");
    const revokeObjectUrl = vi.spyOn(URL, "revokeObjectURL").mockImplementation(() => undefined);
    const clickSpy = vi.spyOn(HTMLAnchorElement.prototype, "click")
        .mockImplementationOnce(() => undefined)
        .mockImplementationOnce(() =>
        {
            throw new Error("blocked popup");
        });

    triggerBrowserDownload(new Blob(["%PDF-1.4"], { type: "application/pdf" }), "ok.pdf");
    expect(createObjectUrl).toHaveBeenCalledTimes(1);
    expect(clickSpy).toHaveBeenCalledTimes(1);
    expect(revokeObjectUrl).toHaveBeenCalledWith("blob:http://localhost/pdf-obj");
    expect(document.body.querySelectorAll("a")).toHaveLength(0);

    expect(() => triggerBrowserDownload(new Blob(["%PDF-1.4"], { type: "application/pdf" }), "fail.pdf")).toThrow("blocked popup");
    expect(revokeObjectUrl).toHaveBeenCalledTimes(2);
    expect(document.body.querySelectorAll("a")).toHaveLength(0);
});

test("BIN-09 attachment download regression uses shared binary transport cleanly", async () =>
{
    stubBase();
    beginSession("att-token");
    const attachmentBytes = new Uint8Array([0x25, 0x50, 0x44, 0x46, 0x2d, 0x31, 0x2e, 0x37]);
    let seenAuth: string | null = null;

    server.use(mockHttp.get("http://localhost/api/v1/attachments/att-1/download", ({ request }) =>
    {
        seenAuth = request.headers.get("authorization");
        return new HttpResponse(attachmentBytes, {
            status: 200,
            headers: {
                "Content-Type": "application/pdf",
                "Content-Disposition": "attachment; filename=\"fallback.pdf\"; filename*=UTF-8''invoice%20%231.pdf",
            },
        });
    }));

    const createObjectUrl = vi.spyOn(URL, "createObjectURL").mockReturnValue("blob:http://localhost/att-obj");
    const revokeObjectUrl = vi.spyOn(URL, "revokeObjectURL").mockImplementation(() => undefined);
    let downloadedName = "";
    vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function (this: HTMLAnchorElement)
    {
        downloadedName = this.download;
    });

    await requestApi.downloadAttachment("att-1", "fallback.pdf");
    expect(seenAuth).toBe("Bearer att-token");
    expect(createObjectUrl).toHaveBeenCalledTimes(1);
    expect(downloadedName).toBe("invoice #1.pdf");
    expect(revokeObjectUrl).toHaveBeenCalledWith("blob:http://localhost/att-obj");

    server.use(mockHttp.get("http://localhost/api/v1/attachments/att-missing/download", () =>
        HttpResponse.json(
            {
                statusCode: 404,
                code: "NOT_FOUND",
                message: "Attachment not found",
                error: "Not Found",
                requestId: "44444444-4444-4444-8444-444444444444",
            },
            { status: 404 },
        )));

    const error = await requestApi.downloadAttachment("att-missing", "missing.pdf").catch((err: unknown) => err);
    expect(isApiFailure(error)).toBe(true);
    if (!isApiFailure(error)) throw new Error("expected ApiFailure");
    expect(error.status).toBe(404);
    expect(error.code).toBe("NOT_FOUND");
    expect(error.requestId).toBe("44444444-4444-4444-8444-444444444444");
    endSession();
});


test.each(["", "not a PDF"])("PDF export rejects invalid body %j and preserves support ID", async (body) =>
{
    stubBase();
    server.use(mockHttp.post(binaryEndpoint, () => new HttpResponse(body, { headers: { "Content-Type": "application/pdf", "X-Request-Id": "pdf-support" } })));
    const download = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => undefined);
    const failure = await exportPdf({ dimension: "STATUS", pageNumber: 1, pageSize: 20, orderBy: "key asc", search: [] }).catch((error: unknown) => error);
    expect(failure).toMatchObject({ kind: "malformed", code: "INVALID_BINARY_RESPONSE", requestId: "pdf-support" });
    expect(download).not.toHaveBeenCalled();
    download.mockRestore();
});


test.each(["abort", "session"])("PDF validation prevents download after %s during signature reading", async (change) =>
{
    stubBase();
    server.use(mockHttp.post(binaryEndpoint, () => new HttpResponse("%PDF-1.4", { headers: { "Content-Type": "application/pdf" } })));
    let started!: () => void;
    const reading = new Promise<void>((resolve) =>
    {
        started = resolve;
    });
    const read = vi.spyOn(FileReader.prototype, "readAsText").mockImplementation(() =>
    {
        started();
    });
    const download = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => undefined);
    const controller = new AbortController();
    beginSession("pdf-validation-token");
    const generation = currentGeneration();
    const pending = exportPdf({ dimension: "STATUS", pageNumber: 1, pageSize: 20, orderBy: "key asc", search: [] }, { signal: controller.signal, expectedGeneration: generation }).catch((error: unknown) => error);
    await reading;
    const reader = read.mock.instances[0];
    if (!(reader instanceof FileReader)) throw new Error("expected FileReader");
    if (change === "abort") controller.abort(); else endSession();
    Object.defineProperty(reader, "result", { value: "%PDF-", configurable: true });
    reader.dispatchEvent(new ProgressEvent("load"));
    const failure = await pending;
    expect(failure).toMatchObject({ kind: "network", message: "Request cancelled" });
    expect(download).not.toHaveBeenCalled();
    read.mockRestore();
    download.mockRestore();
    endSession();
});
