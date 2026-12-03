import { isTaskOverdue } from "./BusinessClock";

export interface ISlaEligibilityInput
{
    requestStatus: string;
    cycleIsActive: boolean;
    currentCycleId: string | null;
    cycleId: string;
    stageStatus: string;
    slotStatus: string;
    dueAt: Date | null;
    now: Date;
}

export interface ISlaNotificationContent
{
    kind: "TASK_OVERDUE_REMINDER" | "TASK_ESCALATED";
    title: string;
    message: string;
    requestId?: string;
    taskId: string;
}

export function isSlaEligible(input: ISlaEligibilityInput): boolean
{
    return (
        input.requestStatus === "PENDING"
        && input.cycleIsActive
        && input.currentCycleId !== null
        && input.currentCycleId === input.cycleId
        && input.stageStatus === "ACTIVE"
        && isTaskOverdue(input.slotStatus, input.dueAt, input.now)
    );
}

export function buildReminderEventKey(
    slotId: string,
    dueAt: Date,
    slotVersion: number,
    recipientId: string,
): string
{
    return `sla-reminder:${slotId}:${dueAt.toISOString()}:v${slotVersion}:${recipientId}`;
}

export function buildEscalationEventKey(
    slotId: string,
    dueAt: Date,
    adminId: string,
): string
{
    return `sla-escalated:${slotId}:${dueAt.toISOString()}:${adminId}`;
}

function safeRoutingLabel(requestNumber: string): string
{
    const trimmed = requestNumber.trim();
    return (trimmed.length > 0 ? trimmed : "Request").slice(0, 64);
}

export function buildOverdueReminderNotification(input: {
    requestId: string;
    slotId: string;
    requestNumber: string;
    stageNumber: number;
}): ISlaNotificationContent
{
    const label = safeRoutingLabel(input.requestNumber);
    return {
        kind: "TASK_OVERDUE_REMINDER",
        title: `Approval task overdue: ${label}`.slice(0, 200),
        message: `Stage ${input.stageNumber} approval task for ${label} is past its SLA deadline.`.slice(0, 1000),
        requestId: input.requestId,
        taskId: input.slotId,
    };
}

export function buildEscalationNotification(input: {
    slotId: string;
    requestNumber: string;
    stageNumber: number;
}): ISlaNotificationContent
{
    const label = safeRoutingLabel(input.requestNumber);
    return {
        kind: "TASK_ESCALATED",
        title: `SLA escalation: ${label}`.slice(0, 200),
        message: `Stage ${input.stageNumber} approval task for ${label} is overdue and requires administrator attention.`.slice(0, 1000),
        taskId: input.slotId,
    };
}
