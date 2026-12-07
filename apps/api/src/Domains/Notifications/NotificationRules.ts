import type { NotificationKind } from "@workflow/contracts";

export type TerminalRequestNotificationStatus = "APPROVED" | "REJECTED" | "RETURNED";

export interface INotificationIntent
{
    recipientId: string;
    logicalEventKey: string;
    kind: NotificationKind;
    title: string;
    message: string;
    requestId: string | null;
    taskId: string | null;
}

export interface ITaskAssignedInput
{
    recipientId: string;
    requestId: string;
    requestNumber: string | null;
    taskId: string;
    stageNumber: 1 | 2;
    cycleId: string;
}

export interface ITaskReassignedInput
{
    recipientId: string;
    requestId: string;
    requestNumber: string | null;
    taskId: string;
    stageNumber: 1 | 2;
    newVersion: number;
}

export interface IRequestTerminalInput
{
    recipientId: string;
    requestId: string;
    requestNumber: string | null;
    cycleId: string;
    status: TerminalRequestNotificationStatus;
}

export interface IRequestWithdrawnInput
{
    recipientIds: readonly string[];
    requestId: string;
    requestNumber: string | null;
    cycleId: string;
    requesterId?: string;
}

function formatRequestLabel(requestNumber: string | null): string
{
    const trimmed = requestNumber?.trim() ?? "";
    return trimmed.length > 0 ? trimmed.slice(0, 64) : "Request";
}

function clampText(value: string, maxLength: number): string
{
    const trimmed = value.trim();
    return trimmed.length <= maxLength ? trimmed : trimmed.slice(0, maxLength).trimEnd();
}

export function taskAssignedEventKey(slotId: string, stageNumber: 1 | 2, cycleId: string): string
{
    return `task-assigned:${slotId}:stage-${stageNumber}:cycle-${cycleId}`;
}

export function taskReassignedEventKey(slotId: string, newVersion: number): string
{
    return `task-reassigned:${slotId}:v${newVersion}`;
}

export function requestTerminalEventKey(cycleId: string, status: TerminalRequestNotificationStatus): string
{
    return `request-terminal:${cycleId}:${status}`;
}

export function requestWithdrawnEventKey(cycleId: string): string
{
    return `request-withdrawn:${cycleId}`;
}

export function buildTaskAssignedNotification(input: ITaskAssignedInput): INotificationIntent
{
    const label = formatRequestLabel(input.requestNumber);
    return {
        recipientId: input.recipientId,
        logicalEventKey: taskAssignedEventKey(input.taskId, input.stageNumber, input.cycleId),
        kind: "TASK_ASSIGNED",
        title: clampText(`Approval task assigned (${label})`, 200),
        message: clampText(`Request ${label} requires your Stage ${input.stageNumber} approval review.`, 1000),
        requestId: input.requestId,
        taskId: input.taskId,
    };
}

export function buildTaskReassignedNotification(input: ITaskReassignedInput): INotificationIntent
{
    const label = formatRequestLabel(input.requestNumber);
    return {
        recipientId: input.recipientId,
        logicalEventKey: taskReassignedEventKey(input.taskId, input.newVersion),
        kind: "TASK_REASSIGNED",
        title: clampText(`Approval task reassigned (${label})`, 200),
        message: clampText(`Stage ${input.stageNumber} approval task for ${label} has been reassigned to you.`, 1000),
        requestId: input.requestId,
        taskId: input.taskId,
    };
}

export function buildRequestTerminalNotification(input: IRequestTerminalInput): INotificationIntent
{
    const label = formatRequestLabel(input.requestNumber);
    const kindByStatus: Record<TerminalRequestNotificationStatus, NotificationKind> = {
        APPROVED: "REQUEST_APPROVED",
        REJECTED: "REQUEST_REJECTED",
        RETURNED: "REQUEST_RETURNED",
    };
    const titleByStatus: Record<TerminalRequestNotificationStatus, string> = {
        APPROVED: `Request approved (${label})`,
        REJECTED: `Request rejected (${label})`,
        RETURNED: `Request returned (${label})`,
    };
    const messageByStatus: Record<TerminalRequestNotificationStatus, string> = {
        APPROVED: `Your request ${label} has been approved.`,
        REJECTED: `Your request ${label} has been rejected.`,
        RETURNED: `Your request ${label} was returned for revision.`,
    };
    return {
        recipientId: input.recipientId,
        logicalEventKey: requestTerminalEventKey(input.cycleId, input.status),
        kind: kindByStatus[input.status],
        title: clampText(titleByStatus[input.status], 200),
        message: clampText(messageByStatus[input.status], 1000),
        requestId: input.requestId,
        taskId: null,
    };
}

export function buildRequestWithdrawnNotifications(input: IRequestWithdrawnInput): INotificationIntent[]
{
    const label = formatRequestLabel(input.requestNumber);
    const logicalEventKey = requestWithdrawnEventKey(input.cycleId);
    const seen = new Set<string>();
    const intents: INotificationIntent[] = [];
    for (const recipientId of input.recipientIds)
    {
        if (!recipientId || recipientId === input.requesterId || seen.has(recipientId))
        {
            continue;
        }
        seen.add(recipientId);
        intents.push({
            recipientId,
            logicalEventKey,
            kind: "REQUEST_WITHDRAWN",
            title: clampText(`Request withdrawn (${label})`, 200),
            message: clampText(`Request ${label} was withdrawn by the requester and no longer requires review.`, 1000),
            requestId: input.requestId,
            taskId: null,
        });
    }
    return intents;
}
