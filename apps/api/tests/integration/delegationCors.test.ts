import { expect, test } from "vitest";
import { preflight } from "../../src/Presentations/cors";

const webOrigin = "http://127.0.0.1:14173";
function creationPreflight(path = "/api/v1/delegations", method = "POST", origin = webOrigin)
{
    return preflight(new Request(`http://127.0.0.1:14174${path}`, {
        method: "OPTIONS",
        headers: {
            Origin: origin,
            "Access-Control-Request-Method": method,
            "Access-Control-Request-Headers": "authorization, content-type, idempotency-key",
        },
    }), [webOrigin]);
}
test("trusted frontend can preflight the required delegation creation header", () =>
{
    const response = creationPreflight();
    expect(response.status).toBe(204);
    expect(response.headers.get("Access-Control-Allow-Origin")).toBe(webOrigin);
    expect(response.headers.get("Access-Control-Allow-Credentials")).toBe("true");
    expect(response.headers.get("Access-Control-Allow-Headers")).toBe("Authorization, Content-Type, X-Request-Id, Idempotency-Key");
    expect(response.headers.get("Access-Control-Allow-Methods")).toBe("GET, POST");
});
test("delegation creation header stays scoped to the exact path, POST and trusted origin", () =>
{
    for (const [path, method, origin] of [
        ["/api/v1/delegations", "GET", webOrigin],
        ["/api/v1/delegations", "PATCH", webOrigin],
        ["/api/v1/delegations/search", "POST", webOrigin],
        ["/api/v1/delegations/eligible-reviewers/search", "POST", webOrigin],
        ["/api/v1/delegations/10000000-0000-4000-8000-000000000001/revoke", "POST", webOrigin],
        ["/api/v1/delegations/", "POST", webOrigin],
        ["/api/v1/delegations", "POST", "http://127.0.0.1:14175"],
    ])
    {
        expect(() => creationPreflight(path, method, origin)).toThrow("FORBIDDEN");
    }
});
