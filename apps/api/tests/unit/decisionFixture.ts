import type { IDecisionState } from "../../src/Domains/Approvals/DecisionRules";

export function decisionState(keys: string[], secondStage = false): IDecisionState
{
    const state: IDecisionState = {
        requestId: "request", cycleId: "cycle", revisionId: "revision", requestVersion: 1,
        context: {
            actorId: "reviewer", roles: ["REVIEWER"], isActive: true, requesterId: "owner",
            requestStatus: "PENDING", currentCycleId: "cycle", slotCycleId: "cycle", cycleIsActive: true,
            slotRevisionId: "revision", submittedRevisionId: "revision", stageStatus: "ACTIVE",
            slotStatus: "ACTIONABLE", assignedReviewerId: "reviewer", expectedVersion: 0, slotVersion: 0,
        },
        stages: [{ id: "first", stageNumber: 1, status: "ACTIVE", slaBusinessMinutes: 480, requiredKeys: keys }],
        slots: keys.map((id) => ({ id, stageId: "first", assignmentKey: id, status: "ACTIONABLE", version: 0 })),
    };
    if (secondStage)
    {
        state.stages.push({ id: "second", stageNumber: 2, status: "WAITING", slaBusinessMinutes: 480, requiredKeys: ["final"] });
        state.slots.push({ id: "final", stageId: "second", assignmentKey: "final", status: "WAITING", version: 0 });
    }
    return state;
}
