import { changePasswordSchema, messageResponseSchema, recoveryCodesResponseSchema, recoveryPasswordSchema, redeemAdminGrantSchema, regenerateCodesSchema, registerRequestSchema, registerResponseSchema, type RegisterRequest } from "@workflow/contracts";
import { httpFor } from "./http";
export const accountApi = {
    register: (input: RegisterRequest, generation: number) => httpFor("/v1/auth/register", registerResponseSchema, { method: "POST", body: registerRequestSchema.parse(input), generation }),
    recover: (input: unknown, assisted: boolean, generation: number) => httpFor(assisted ? "/v1/auth/recovery/admin-grants/redeem" : "/v1/auth/recovery/password", messageResponseSchema, { method: "POST", body: (assisted ? redeemAdminGrantSchema : recoveryPasswordSchema).parse(input), generation }),
    changePassword: (input: unknown, generation: number) => httpFor("/v1/auth/password/change", messageResponseSchema, { method: "POST", body: changePasswordSchema.parse(input), generation }),
    regenerate: (input: unknown, generation: number) => httpFor("/v1/auth/recovery/codes/regenerate", recoveryCodesResponseSchema, { method: "POST", body: regenerateCodesSchema.parse(input), generation }),
};
