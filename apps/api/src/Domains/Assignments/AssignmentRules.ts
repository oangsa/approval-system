import type { CreateDelegation, DelegationDTO } from "@workflow/contracts";
import type { IActor } from "../Identity/Identity";
import { ApprovalTaskError } from "../Approvals/ApprovalTaskRules";

export interface IDelegationRecord
{
    id: string; originalReviewerId: string; delegateUserId: string; startsAt: Date; endsAt: Date;
    taskIds: string[] | null; revokedAt: Date | null; version: number;
}
export interface IAssignmentScope
{
    id: string; reviewerId: string; requesterId: string;
}
export function assertReviewer(actor: IActor): void
{
    if (!actor.account.isActive || !actor.roles.includes("REVIEWER")) throw new ApprovalTaskError("FORBIDDEN");
}
export function assertDelegation(body: CreateDelegation, actorId: string, candidateEligible: boolean, slots: IAssignmentScope[], now: Date): void
{
    if (new Date(body.endsAt) <= now || new Date(body.endsAt) <= new Date(body.startsAt)) throw new ApprovalTaskError("VALIDATION_ERROR");
    if (!candidateEligible || actorId === body.delegateUserId || slots.some((slot) => slot.reviewerId !== actorId || slot.requesterId === actorId || slot.requesterId === body.delegateUserId) || body.scope.taskIds && body.scope.taskIds.length !== slots.length)
    {
        throw new ApprovalTaskError("ASSIGNMENT_NOT_ELIGIBLE");
    }
}
export function delegationDto(record: IDelegationRecord, now = new Date()): DelegationDTO
{
    return { id: record.id, originalReviewerId: record.originalReviewerId, delegateUserId: record.delegateUserId,
        startsAt: record.startsAt.toISOString(), endsAt: record.endsAt.toISOString(), scope: { taskIds: record.taskIds ?? [] },
        status: record.revokedAt ? "REVOKED" : now < record.startsAt ? "SCHEDULED" : now >= record.endsAt ? "EXPIRED" : "ACTIVE", version: record.version };
}
