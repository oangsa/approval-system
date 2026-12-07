import { registerRequestSchema, type RegisterRequest } from "@workflow/contracts";
import { accountApi } from "~/api/accounts";
import { endSession } from "~/api/tokenStore";
export function registerAccount(input: RegisterRequest, generation: number)
{
    return accountApi.register(registerRequestSchema.parse(input), generation);
}
export const recoverAccount = accountApi.recover;
export const changeAccountPassword = accountApi.changePassword;
export const regenerateRecoveryCodes = accountApi.regenerate;
export function finishPasswordReset()
{
    endSession();
}
