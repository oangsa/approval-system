import type { ISlaNotificationContent } from "./SlaRules";

export interface ISchedulerIdentity
{
    subject: string;
    email: string;
}

export interface ISchedulerIdentityVerifier
{
    Verify(authorizationHeader: string | null): Promise<ISchedulerIdentity>;
}

export interface ISlaCandidate
{
    slotId: string;
    requestId: string;
}

export interface ISlaLockedSlot
{
    requestId: string;
    requesterId: string;
    requestNumber: string;
    requestStatus: string;
    currentCycleId: string | null;
    cycleId: string;
    cycleIsActive: boolean;
    stageId: string;
    stageNumber: number;
    stageStatus: string;
    slotId: string;
    slotStatus: string;
    slotVersion: number;
    reviewerId: string;
    dueAt: Date | null;
    eligibleReviewerId: string | null;
    eligibleDelegateIds: string[];
    activeAdminIds: string[];
}

export interface IClaimSlaEventInput
{
    logicalEventKey: string;
    eventType: "TASK_OVERDUE_REMINDER" | "TASK_ESCALATED";
    taskId: string;
    requestId: string;
    cycleId: string;
    recipientId: string;
    dueAt: Date;
    now: Date;
    notification: ISlaNotificationContent;
}

export interface ISlaRepository
{
    LockSlot(slotId: string, now: Date): Promise<ISlaLockedSlot | null>;
    ClaimAndRecordNotification(input: IClaimSlaEventInput): Promise<boolean>;
}

export interface ISlaUnitOfWork
{
    SelectOverdueCandidates(now: Date, limit: number): Promise<ISlaCandidate[]>;
    Run<T>(operation: (repository: ISlaRepository) => Promise<T>): Promise<T>;
}
