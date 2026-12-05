export type SchedulerIdentityErrorCode = "INVALID_IDENTITY" | "DISALLOWED_IDENTITY" | "IDENTITY_UNAVAILABLE";

export class SchedulerIdentityError extends Error
{
    constructor(public readonly code: SchedulerIdentityErrorCode)
    {
        super(code);
    }
}
