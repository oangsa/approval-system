import { afterEach, expect, test, vi } from "vitest";
import { messageResponseSchema } from "@workflow/contracts";
import { http, httpFor, refreshAccessToken } from "../../app/api/http";
import { beginSession, currentGeneration, endSession, readAccessToken } from "../../app/api/tokenStore";

const paths = ["/v1/auth/password/change", "/v1/auth/recovery/password", "/v1/auth/recovery/admin-grants/redeem"];
function deferred<T>()
{
    let resolve!: (value: T) => void;
    const promise = new Promise<T>((done) =>
    {
        resolve = done;
    });
    return { promise, resolve };
}
function setup()
{
    vi.stubEnv("VITE_API_BASE_URL", "http://localhost/api");
    beginSession("synthetic-current-token");
}
afterEach(() =>
{
    vi.restoreAllMocks(); endSession();
});
test.each(paths)("%s waits for a cookie refresh turn and uses its current token", async (path) =>
{
    setup();
    const started = deferred<void>(), release = deferred<void>(), order: string[] = [];
    vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) =>
    {
        const url = String(input);
        if (url.endsWith("/refresh"))
        {
            order.push("refresh"); started.resolve(); await release.promise;
            return Response.json({ accessToken: "synthetic-refreshed-token" });
        }
        order.push("account");
        expect(new Headers(init?.headers).get("Authorization")).toBe("Bearer synthetic-refreshed-token");
        return Response.json({ message: "Synthetic completion" });
    });
    const refresh = refreshAccessToken();
    await started.promise;
    const account = http(path, { method: "POST", body: {} });
    try
    {
        await Promise.resolve(); expect(order).toEqual(["refresh"]);
    }
    finally
    {
        release.resolve();
    }
    expect(await refresh).toBe(true); await expect(account).resolves.toEqual({ message: "Synthetic completion" });
    expect(order).toEqual(["refresh", "account"]);
});
test.each(paths)("%s completes its cookie response before a later session transition", async (path) =>
{
    setup();
    const started = deferred<void>(), release = deferred<string>(), order: string[] = [];
    vi.spyOn(globalThis, "fetch").mockImplementation(async (input) =>
    {
        if (String(input).endsWith(path))
        {
            order.push("account");
            return { ok: true, status: 200, text: () =>
            {
                started.resolve(); return release.promise;
            } } as Response;
        }
        order.push("login"); return Response.json({ accessToken: "synthetic-new-token" });
    });
    const old = http(path, { method: "POST", body: {} }).catch((error: unknown) => error);
    await started.promise;
    beginSession("synthetic-new-session"); const generation = currentGeneration();
    const next = http("/v1/auth/login", { method: "POST", body: {}, generation });
    try
    {
        await Promise.resolve(); expect(order).toEqual(["account"]);
    }
    finally
    {
        release.resolve('{"message":"Synthetic completion"}');
    }
    expect(await old).toMatchObject({ kind: "network" });
    await expect(next).resolves.toEqual({ accessToken: "synthetic-new-token" });
    expect(order).toEqual(["account", "login"]);
    expect(readAccessToken()).toEqual({ token: "synthetic-new-session", generation });
});
test.each(paths)("%s releases its turn before authenticated refresh and one retry", async (path) =>
{
    setup();
    const order: string[] = [], bodies: unknown[] = [];
    vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) =>
    {
        if (String(input).endsWith("/refresh"))
        {
            order.push("refresh"); return Response.json({ accessToken: "synthetic-refreshed-token" });
        }
        order.push("account"); bodies.push(init?.body);
        return new Headers(init?.headers).get("Authorization") === "Bearer synthetic-refreshed-token" ? Response.json({ message: "Synthetic completion" }) : new Response(null, { status: 401 });
    });
    await expect(http(path, { method: "POST", body: { currentPassword: "synthetic-fixture" } })).resolves.toEqual({ message: "Synthetic completion" });
    expect(order).toEqual(["account", "refresh", "account"]);
    expect(bodies).toEqual([JSON.stringify({ currentPassword: "synthetic-fixture" }), JSON.stringify({ currentPassword: "synthetic-fixture" })]);
});
test.each(["400", "503", "network", "body", "malformed"])("recovery cookie turn settles after %s and later work remains live", async (failure) =>
{
    setup();
    const generation = currentGeneration();
    vi.spyOn(globalThis, "fetch").mockImplementation(async (input) =>
    {
        if (String(input).endsWith("/login")) return Response.json({ message: "Synthetic next operation" });
        if (failure === "network") throw new Error("Synthetic transport interruption");
        if (failure === "malformed") return new Response("{");
        if (failure === "body") return { ok: true, status: 200, text: async () =>
        {
            throw new Error("Synthetic body interruption");
        } } as unknown as Response;
        return new Response(null, { status: Number(failure) });
    });
    await expect(httpFor(paths[0]!, messageResponseSchema, { method: "POST", body: {} })).rejects.toBeDefined();
    await expect(http("/v1/auth/login", { method: "POST", body: {} })).resolves.toEqual({ message: "Synthetic next operation" });
    expect(currentGeneration()).toBe(generation);
});
test("queued account work checks its owner before dispatch and terminal 401 does not loop", async () =>
{
    setup(); const started = deferred<void>(), release = deferred<void>(); let accountCalls = 0;
    vi.spyOn(globalThis, "fetch").mockImplementation(async (input) =>
    {
        if (String(input).endsWith("/login"))
        {
            started.resolve(); await release.promise; return Response.json({ message: "Synthetic login completion" });
        }
        accountCalls++; return new Response(null, { status: 401 });
    });
    const login = http("/v1/auth/login", { method: "POST", body: {} }); await started.promise;
    const account = http(paths[0]!, { method: "POST", body: {} }).catch((error: unknown) => error);
    beginSession("synthetic-next-owner"); release.resolve();
    await login.catch(() => undefined); expect(await account).toMatchObject({ kind: "network" }); expect(accountCalls).toBe(0);
    await expect(http(paths[0]!, { method: "POST", body: {} })).rejects.toBeDefined();
    // One account attempt and one failed refresh; no recursive retry or stranded queue.
    expect(accountCalls).toBe(2); expect(readAccessToken()).toBeNull();
});
