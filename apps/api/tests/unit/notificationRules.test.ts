import { describe, expect, test } from "vitest";
import {
    buildRequestTerminalNotification,
    buildRequestWithdrawnNotifications,
    buildTaskAssignedNotification,
    buildTaskReassignedNotification,
    requestTerminalEventKey,
    requestWithdrawnEventKey,
    taskAssignedEventKey,
    taskReassignedEventKey,
} from "../../src/Domains/Notifications/NotificationRules";

describe("NotificationRules", () =>
{
    const slotId = "11111111-1111-4111-8111-111111111111";
    const cycleId = "22222222-2222-4222-8222-222222222222";
    const requestId = "33333333-3333-4333-8333-333333333333";
    const reviewerId = "44444444-4444-4444-8444-444444444444";
    const secondReviewerId = "55555555-5555-4555-8555-555555555555";
    const requesterId = "66666666-6666-4666-8666-666666666666";

    test("builds deterministic logicalEventKeys for workflow events", () =>
    {
        expect(taskAssignedEventKey(slotId, 1, cycleId)).toBe(`task-assigned:${slotId}:stage-1:cycle-${cycleId}`);
        expect(taskAssignedEventKey(slotId, 2, cycleId)).toBe(`task-assigned:${slotId}:stage-2:cycle-${cycleId}`);
        expect(taskReassignedEventKey(slotId, 3)).toBe(`task-reassigned:${slotId}:v3`);
        expect(requestTerminalEventKey(cycleId, "APPROVED")).toBe(`request-terminal:${cycleId}:APPROVED`);
        expect(requestTerminalEventKey(cycleId, "REJECTED")).toBe(`request-terminal:${cycleId}:REJECTED`);
        expect(requestTerminalEventKey(cycleId, "RETURNED")).toBe(`request-terminal:${cycleId}:RETURNED`);
        expect(requestWithdrawnEventKey(cycleId)).toBe(`request-withdrawn:${cycleId}`);

    });

    test("builds TASK_ASSIGNED and TASK_REASSIGNED intents with safe title, message, and references", () =>
    {
        const assigned = buildTaskAssignedNotification({
            recipientId: reviewerId,
            requestId,
            requestNumber: "REQ-00000042",
            taskId: slotId,
            stageNumber: 2,
            cycleId,
        });

        expect(assigned).toEqual({
            recipientId: reviewerId,
            logicalEventKey: `task-assigned:${slotId}:stage-2:cycle-${cycleId}`,
            kind: "TASK_ASSIGNED",
            title: "Approval task assigned (REQ-00000042)",
            message: "Request REQ-00000042 requires your Stage 2 approval review.",
            requestId,
            taskId: slotId,
        });

        const reassigned = buildTaskReassignedNotification({
            recipientId: secondReviewerId,
            requestId,
            requestNumber: "REQ-00000042",
            taskId: slotId,
            stageNumber: 1,
            newVersion: 2,
        });

        expect(reassigned).toEqual({
            recipientId: secondReviewerId,
            logicalEventKey: `task-reassigned:${slotId}:v2`,
            kind: "TASK_REASSIGNED",
            title: "Approval task reassigned (REQ-00000042)",
            message: "Stage 1 approval task for REQ-00000042 has been reassigned to you.",
            requestId,
            taskId: slotId,
        });
    });

    test("builds terminal request notifications for APPROVED, REJECTED, and RETURNED", () =>
    {
        const cases = [
            ["APPROVED", "REQUEST_APPROVED", "Request approved (REQ-00000009)"],
            ["REJECTED", "REQUEST_REJECTED", "Request rejected (REQ-00000009)"],
            ["RETURNED", "REQUEST_RETURNED", "Request returned (REQ-00000009)"],
        ] as const;

        for (const [status, expectedKind, expectedTitle] of cases)
        {
            const intent = buildRequestTerminalNotification({
                recipientId: requesterId,
                requestId,
                requestNumber: "REQ-00000009",
                cycleId,
                status,
            });
            expect(intent).toMatchObject({
                recipientId: requesterId,
                logicalEventKey: `request-terminal:${cycleId}:${status}`,
                kind: expectedKind,
                title: expectedTitle,
                requestId,
                taskId: null,
            });
            expect(intent.message).toContain("REQ-00000009");
        }
    });

    test("builds REQUEST_WITHDRAWN intents deduplicating recipients and excluding requester", () =>
    {
        const intents = buildRequestWithdrawnNotifications({
            recipientIds: [reviewerId, requesterId, secondReviewerId, reviewerId, ""],
            requestId,
            requestNumber: "REQ-00000015",
            cycleId,
            requesterId,
        });

        expect(intents).toHaveLength(2);
        expect(intents.map((item) => item.recipientId)).toEqual([reviewerId, secondReviewerId]);
        for (const intent of intents)
        {
            expect(intent).toMatchObject({
                logicalEventKey: `request-withdrawn:${cycleId}`,
                kind: "REQUEST_WITHDRAWN",
                requestId,
                taskId: null,
            });
            expect(intent.title).toContain("REQ-00000015");
            expect(intent.message).toContain("REQ-00000015");
        }
    });

});
