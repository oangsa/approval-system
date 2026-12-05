import { paginationSchema, refreshResponseSchema } from "@workflow/contracts";
import { parseContentDispositionFileName, triggerBrowserDownload } from "~/lib/download";
import { ApiFailure, parseErrorEnvelope } from "./errors";
import { currentGeneration, endSession, readAccessToken, writeAccessToken } from "./tokenStore";

export interface IHttpOptions extends Omit<RequestInit, "body">
{
    body?: unknown;
    generation?: number;
}

export interface IBinaryHttpOptions extends IHttpOptions
{
    expectedContentType?: string | readonly string[];
    fallbackFileName?: string;
    defaultFileName?: string;
    accept?: string;
}

export interface IBinaryHttpResult
{
    blob: Blob;
    fileName: string;
    contentType: string;
    requestId: string | null;
}

function parseJsonSafely(text: string): unknown
{
    if (!text)
    {
        return undefined;
    }
    try
    {
        return JSON.parse(text);
    }
    catch
    {
        return undefined;
    }
}

function matchesExpectedContentType(actualMediaType: string, expected: string | readonly string[]): boolean
{
    const list = typeof expected === "string" ? [expected] : expected;
    return list.some((candidate) => candidate.trim().toLowerCase() === actualMediaType);
}

export function apiBaseUrl(): string
{
    return import.meta.env.VITE_API_BASE_URL || "/api";
}
function baseUrl(): string
{
    return apiBaseUrl();
}
export function abortFailure(): ApiFailure
{
    return new ApiFailure({ kind: "network", message: "Request cancelled", cause: new DOMException("Aborted", "AbortError") });
}
async function readBody(response: Response): Promise<unknown>
{
    if (response.status === 204) return undefined;
    const text = await response.text();
    if (!text) return undefined;
    try
{
 return JSON.parse(text);
}
 catch
{
 return undefined;
}
}
function failureFor(response: Response, body: unknown): ApiFailure
{
    const envelope = parseErrorEnvelope(response, body);
    return new ApiFailure({ kind: "http", status: response.status, code: envelope.code, message: envelope.message, requestId: envelope.requestId, details: envelope.details });
}

let cookieQueue: Promise<void> = Promise.resolve();
function enqueue<T>(work: () => Promise<T>): Promise<T>
{
    const result = cookieQueue.then(work);
    cookieQueue = result.then(() => undefined, () => undefined);
    return result;
}
const authPaths = new Set(["/v1/auth/login", "/v1/auth/refresh", "/v1/auth/logout", "/v1/auth/logout-all"]);
const recoveryCookiePaths = new Set(["/v1/auth/password/change", "/v1/auth/recovery/password", "/v1/auth/recovery/admin-grants/redeem"]);
let refreshInFlight: { generation: number; promise: Promise<boolean> } | null = null;

export function refreshAccessToken(generation = currentGeneration()): Promise<boolean>
{
    if (generation !== currentGeneration()) return Promise.resolve(false);
    if (refreshInFlight?.generation === generation) return refreshInFlight.promise;
    const promise = enqueue(async () =>
    {
        if (generation !== currentGeneration()) return false;
        try
        {
            const response = await fetch(`${baseUrl()}/v1/auth/refresh`, { method: "POST", credentials: "include", headers: { Accept: "application/json" } });
            const payload = await readBody(response);
            if (generation !== currentGeneration()) return false;
            const parsed = refreshResponseSchema.safeParse(payload);
            if (!response.ok || !parsed.success)
            {
                endSession(generation);
                return false;
            }
            return writeAccessToken(parsed.data.accessToken, generation);
        }
        catch
        {
            endSession(generation);
            return false;
        }
    });
    refreshInFlight = { generation, promise };
    void promise.finally(() =>
{
 if (refreshInFlight?.promise === promise) refreshInFlight = null;
});
    return promise;
}

async function send(path: string, options: IHttpOptions, generation: number, allowRefresh: boolean, capturedRevocation = false): Promise<{ payload: unknown; response: Response }>
{
    if (!capturedRevocation && generation !== currentGeneration()) throw abortFailure();
    const { body, generation: ignoredGeneration, headers, ...init } = options;
    void ignoredGeneration;
    const requestHeaders = new Headers(headers);
    requestHeaders.set("Accept", "application/json");
    if (body !== undefined) requestHeaders.set("Content-Type", "application/json");
    let response: Response;
    let payload: unknown;
    try
    {
        const perform = async () =>
        {
            if (!capturedRevocation && generation !== currentGeneration()) throw abortFailure();
            const token = readAccessToken();
            if (!requestHeaders.has("Authorization") && token?.generation === generation) requestHeaders.set("Authorization", `Bearer ${token.token}`);
            const received = await fetch(`${baseUrl()}${path}`, { ...init, headers: requestHeaders, credentials: "include", body: body === undefined ? undefined : JSON.stringify(body) });
            return { response: received, payload: await readBody(received) };
        };
        // Release the cookie turn before refresh/retry can enqueue its own turn.
        const received = recoveryCookiePaths.has(path) ? await enqueue(perform) : await perform();
        response = received.response; payload = received.payload;
    }
    catch (cause)
    {
        if (!capturedRevocation && generation !== currentGeneration()) throw abortFailure();
        throw new ApiFailure({ kind: "network", message: "Network request failed", cause });
    }
    if (!capturedRevocation && generation !== currentGeneration()) throw abortFailure();
    if (response.ok) return { payload, response };
    const eligible = allowRefresh && !authPaths.has(path) && requestHeaders.has("Authorization");
    if (response.status === 401 && eligible)
    {
        if (await refreshAccessToken(generation)) return send(path, options, generation, false);
        if (generation !== currentGeneration()) throw failureFor(response, payload);
    }
    else if (response.status === 401 && !allowRefresh && !authPaths.has(path) && requestHeaders.has("Authorization")) endSession(generation);
    throw failureFor(response, payload);
}

async function httpResponse(path: string, options: IHttpOptions = {}): Promise<{ payload: unknown; response: Response }>
{
    const generation = options.generation ?? currentGeneration();
    if (authPaths.has(path)) return enqueue(() => send(path, options, generation, false));
    return send(path, options, generation, true);
}
export async function http(path: string, options: IHttpOptions = {}): Promise<unknown>
{
    return (await httpResponse(path, options)).payload;
}
export async function httpPageFor<T>(path: string, schema: { parse(value: unknown): T[] }, options: IHttpOptions = {})
{
    const { payload, response } = await httpResponse(path, options);
    return { items: schema.parse(payload), pagination: paginationSchema.parse(JSON.parse(response.headers.get("X-Pagination") ?? "null")) };
}
export function revokeSession(token: string | null, retryGeneration?: number): Promise<unknown>
{
    const generation = currentGeneration();
    const headers = token ? { Authorization: `Bearer ${token}` } : undefined;
    return enqueue(() =>
    {
        if (retryGeneration !== undefined && retryGeneration !== currentGeneration()) throw abortFailure();
        return send("/v1/auth/logout", { method: "POST", headers }, generation, false, true).then(({ payload }) => payload);
    });
}
export async function httpFor<T>(path: string, schema: { parse(value: unknown): T }, options: IHttpOptions = {}): Promise<T>
{
    return schema.parse(await http(path, options));
}

async function sendBinary(path: string, options: IBinaryHttpOptions, generation: number, allowRefresh: boolean): Promise<IBinaryHttpResult>
{
    if (options.signal?.aborted || generation !== currentGeneration())
    {
        throw abortFailure();
    }

    const {
        body,
        generation: ignoredGeneration,
        expectedContentType,
        fallbackFileName,
        defaultFileName,
        accept,
        headers,
        ...init
    } = options;
    void ignoredGeneration;

    const requestHeaders = new Headers(headers);
    if (accept && !requestHeaders.has("Accept"))
    {
        requestHeaders.set("Accept", accept);
    }
    if (body !== undefined && !requestHeaders.has("Content-Type"))
    {
        requestHeaders.set("Content-Type", "application/json");
    }

    const token = readAccessToken();
    if (!requestHeaders.has("Authorization") && token?.generation === generation)
    {
        requestHeaders.set("Authorization", `Bearer ${token.token}`);
    }

    const eligible = allowRefresh && !authPaths.has(path) && requestHeaders.has("Authorization");
    let response: Response;
    try
    {
        response = await fetch(`${baseUrl()}${path}`, {
            ...init,
            headers: requestHeaders,
            credentials: "include",
            body: body === undefined ? undefined : JSON.stringify(body),
        });
    }
    catch (cause)
    {
        if (options.signal?.aborted || generation !== currentGeneration())
        {
            throw abortFailure();
        }
        throw new ApiFailure({ kind: "network", message: "Network request failed", cause });
    }

    if (options.signal?.aborted || generation !== currentGeneration())
    {
        throw abortFailure();
    }

    if (!response.ok)
    {
        const errorText = await response.text().catch(() => "");
        if (options.signal?.aborted || generation !== currentGeneration())
        {
            throw abortFailure();
        }
        const errorBody = parseJsonSafely(errorText);

        if (response.status === 401 && eligible)
        {
            if (await refreshAccessToken(generation))
            {
                return sendBinary(path, options, generation, false);
            }
            if (generation !== currentGeneration())
            {
                throw failureFor(response, errorBody);
            }
        }
        else if (response.status === 401 && !allowRefresh && !authPaths.has(path) && requestHeaders.has("Authorization"))
        {
            endSession(generation);
        }

        throw failureFor(response, errorBody);
    }

    const rawContentType = response.headers.get("Content-Type") ?? "";
    const mediaType = rawContentType.split(";")[0]?.trim().toLowerCase() ?? "";
    if (expectedContentType !== undefined && !matchesExpectedContentType(mediaType, expectedContentType))
    {
        throw new ApiFailure({
            kind: "malformed",
            status: response.status,
            code: "INVALID_BINARY_RESPONSE",
            message: `Unexpected response content type: ${mediaType || "unknown"}`,
            requestId: response.headers.get("x-request-id") ?? undefined,
        });
    }

    let blob: Blob;
    try
    {
        if (typeof response.blob === "function")
        {
            blob = await response.blob();
        }
        else
        {
            const buffer = await response.arrayBuffer();
            blob = new Blob([buffer], { type: mediaType || "application/octet-stream" });
        }
    }
    catch (cause)
    {
        if (options.signal?.aborted || generation !== currentGeneration())
        {
            throw abortFailure();
        }
        throw new ApiFailure({ kind: "network", message: "Network request failed", cause });
    }

    if (options.signal?.aborted || generation !== currentGeneration())
    {
        throw abortFailure();
    }

    const fileName = parseContentDispositionFileName(
        response.headers.get("Content-Disposition"),
        fallbackFileName,
        defaultFileName,
    );

    return {
        blob,
        fileName,
        contentType: mediaType || blob.type || "application/octet-stream",
        requestId: response.headers.get("x-request-id"),
    };
}

export async function httpBinary(path: string, options: IBinaryHttpOptions = {}): Promise<IBinaryHttpResult>
{
    const generation = options.generation ?? currentGeneration();
    if (authPaths.has(path))
    {
        return enqueue(() => sendBinary(path, options, generation, false));
    }
    return sendBinary(path, options, generation, true);
}

export async function httpBinaryDownload(path: string, options: IBinaryHttpOptions = {}): Promise<IBinaryHttpResult>
{
    const generation = options.generation ?? currentGeneration();
    const result = await httpBinary(path, { ...options, generation });
    if (options.signal?.aborted || generation !== currentGeneration())
    {
        throw abortFailure();
    }
    triggerBrowserDownload(result.blob, result.fileName);
    return result;
}

/** JSON DTOs retain their frozen shape; individual editable resources carry ETag versions. */
export async function httpVersionedFor<T>(path: string, schema: { parse(value: unknown): T }, options: IHttpOptions = {})
{
    const { payload, response } = await httpResponse(path, options);
    const match = /^"(\d+)"$/.exec(response.headers.get("ETag") ?? "");
    const version = match ? Number(match[1]) : NaN;
    if (!Number.isSafeInteger(version) || version < 0) throw new ApiFailure({ kind: "malformed", message: "Resource version is missing. Refresh before editing." });
    return { data: schema.parse(payload), version };
}
