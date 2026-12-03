import { ZodError } from "zod";
import { registerRequestSchema, type RegisterRequest } from "@workflow/contracts";
import { accountApi } from "~/api/accounts";
import { endSession } from "~/api/tokenStore";
import { isApiFailure } from "~/api/errors";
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
export function accountFailure(failure: unknown)
{
    if (failure instanceof ZodError) return failure.issues[0]?.message ?? "Check the fields.";
    if (isApiFailure(failure))
    {
        if (failure.status === 409) return "This record changed or conflicts with an existing record. Refresh before trying again.";
        if (failure.status === 429) return "Too many attempts. Wait before trying again.";
        if (failure.status === 400) return "The recovery credential or current password is invalid. Check your information.";
        if (failure.status === 401 || failure.status === 403) return "This action is unavailable for your current account. Sign in again.";
        return failure.message;
    }
    return "Could not complete this action. Check your connection. Registration is never repeated automatically.";
}
