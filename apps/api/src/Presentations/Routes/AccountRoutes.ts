import { z } from "zod";
import { changePasswordSchema, messageResponseSchema, recoveryCodesResponseSchema, recoveryPasswordSchema, redeemAdminGrantSchema, regenerateCodesSchema, registerRequestSchema, registerResponseSchema } from "@workflow/contracts";
import type { IIdentityHttpDependencies } from "../composition";
import type { AccountService } from "../../Applications/Accounts/AccountService";
import { requireAuthentication } from "../Guards/authentication";
import { HttpError } from "../errors";
import { clientSource } from "../clientSource";

export const accountAuthDescriptors = [
    ["POST", "/api/v1/auth/register", registerRequestSchema, registerResponseSchema, 201],
    ["POST", "/api/v1/auth/recovery/password", recoveryPasswordSchema, messageResponseSchema, 200],
    ["POST", "/api/v1/auth/recovery/admin-grants/redeem", redeemAdminGrantSchema, messageResponseSchema, 200],
    ["POST", "/api/v1/auth/recovery/codes/regenerate", regenerateCodesSchema, recoveryCodesResponseSchema, 200],
    ["POST", "/api/v1/auth/password/change", changePasswordSchema, messageResponseSchema, 200],
] as const;
export function parseAccountBody<T>(schema: z.ZodType<T>, value: unknown): T
{
    const result = schema.safeParse(value);
    if (!result.success) throw new HttpError("VALIDATION_ERROR");
    return result.data;
}
export async function accountBody(request: Request): Promise<unknown>
{
    try
    {
        return await request.json();
    }
    catch
    {
        throw new HttpError("BAD_REQUEST");
    }
}
export interface IAccountRouter
{
    route(method: "GET" | "POST" | "PATCH" | "PUT", path: string, handler: (context: { request: Request; params: Record<string, string> }) => Promise<Response>, hook: { parse: "none" }): unknown;
}
export function registerAccountAuthRoutes(app: IAccountRouter, identity: IIdentityHttpDependencies, service: AccountService)
{
    for (const [method, path] of accountAuthDescriptors)
    {
        app.route(method, path, async ({ request }) =>
        {
            const actor = path.endsWith("/codes/regenerate") || path.endsWith("/password/change") ? await requireAuthentication(request.headers.get("authorization"), identity.authenticate) : null;
            const body = await accountBody(request);
            if (path.endsWith("/register")) return Response.json(registerResponseSchema.parse(await service.Register(parseAccountBody(registerRequestSchema, body), clientSource(request))), { status: 201 });
            if (path.endsWith("/codes/regenerate"))
            {
                if (!actor) throw new HttpError("UNAUTHENTICATED");
                const input = parseAccountBody(regenerateCodesSchema, body);
                return Response.json(recoveryCodesResponseSchema.parse(await service.RegenerateCodes(actor, input.currentPassword)));
            }
            let result;
            if (path.endsWith("/password/change"))
            {
                if (!actor) throw new HttpError("UNAUTHENTICATED");
                const input = parseAccountBody(changePasswordSchema, body);
                result = await service.ChangePassword(actor, input.currentPassword, input.newPassword);
            }
            else if (path.endsWith("/admin-grants/redeem"))
            {
                const input = parseAccountBody(redeemAdminGrantSchema, body);
                result = await service.Recover(input.email, input.oneTimeCode, input.newPassword, "grant", clientSource(request));
            }
            else
            {
                const input = parseAccountBody(recoveryPasswordSchema, body);
                result = await service.Recover(input.email, input.recoveryCode, input.newPassword, "code", clientSource(request));
            }
            return Response.json(messageResponseSchema.parse(result), { headers: { "Set-Cookie": `refreshToken=; Path=/api/v1/auth; HttpOnly; SameSite=Strict; Max-Age=0${identity.cookieSecure ? "; Secure" : ""}` } });
        }, { parse: "none" });
    }
}
