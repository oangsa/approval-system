import type { UserRole } from "@workflow/contracts";
export type AccountErrorCode = "IDEMPOTENCY_CONFLICT" | "CONFLICT" | "NOT_FOUND" | "FORBIDDEN" | "UNAUTHENTICATED" | "VALIDATION_ERROR" | "RECOVERY_CREDENTIAL_INVALID" | "RATE_LIMITED";
export class AccountError extends Error
{
    constructor(public readonly code: AccountErrorCode)
    {
        super(code);
    }
}
export function assertVersion(actual: number, expected: number)
{
    if (actual !== expected) throw new AccountError("CONFLICT");
}
export function assertAccountChange(actorId: string, target: { id: string; isActive: boolean; roles: readonly UserRole[] }, active: boolean, roles: readonly UserRole[], otherActiveAdmins: number)
{
    if (actorId === target.id && roles.some((role) => !target.roles.includes(role))) throw new AccountError("FORBIDDEN");
    if (target.isActive && target.roles.includes("ADMINISTRATOR") && (!active || !roles.includes("ADMINISTRATOR")) && otherActiveAdmins === 0) throw new AccountError("CONFLICT");
}
