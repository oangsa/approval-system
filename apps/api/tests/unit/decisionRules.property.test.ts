import * as fc from "fast-check";
import { expect, test } from "vitest";
import { decideTransition } from "../../src/Domains/Approvals/DecisionRules";
import { decisionState } from "./decisionFixture";

const decision = fc.constantFrom("APPROVE", "RETURN", "REJECT");
const order = fc.shuffledSubarray(["a", "b", "c", "d", "e"], { minLength: 1 });
const approval = { decision: "APPROVE", expectedVersion: 0 } as const;

test("ALL counts each slot once in any order and gates the next stage", () =>
{
    fc.assert(fc.property(order, fc.boolean(), (votes, second) =>
    {
        const state = decisionState([...votes].sort(), second);
        for (const [index, id] of votes.entries())
        {
            const last = index === votes.length - 1;
            expect(decideTransition(state, id, approval)).toEqual({
                stageId: "first", stageComplete: last, requestStatus: last && !second ? "APPROVED" : "PENDING",
                currentStageNumber: last ? (second ? 2 : null) : 1,
            });
            state.slots.find((slot) => slot.id === id)!.status = "APPROVED";
            expect(() => decideTransition(state, id, approval)).toThrow("APPROVAL_TASK_STALE");
            if (second)
            {
                expect(() => decideTransition(state, "final", approval)).toThrow("APPROVAL_TASK_STALE");
            }
        }
        if (second)
        {
            state.stages[0]!.status = "COMPLETED";
            state.stages[1]!.status = "ACTIVE";
            state.slots.at(-1)!.status = "ACTIONABLE";
            expect(decideTransition(state, "final", approval)).toMatchObject({
                stageComplete: true, requestStatus: "APPROVED", currentStageNumber: null,
            });
        }
    }), { numRuns: 100 });
});

test("return and rejection close a partially voted cycle and block subsequent decisions", () =>
{
    fc.assert(fc.property(order, fc.nat(4), fc.boolean(), fc.constantFrom("RETURN", "REJECT"), decision,
        (votes, count, second, action, retry) =>
        {
            const state = decisionState(votes, second);
            const index = count % votes.length;
            for (const slot of state.slots.slice(0, index))
            {
                slot.status = "APPROVED";
            }
            const body = { decision: action, expectedVersion: 0, reason: "Missing information" };
            const result = decideTransition(state, votes[index]!, body);
            expect(result).toMatchObject({
                requestStatus: action === "RETURN" ? "RETURNED" : "REJECTED", stageComplete: true, currentStageNumber: null,
            });
            state.context.requestStatus = result.requestStatus;
            expect(() => decideTransition(state, votes.at(-1)!, { ...body, decision: retry })).toThrow("APPROVAL_TASK_STALE");
        }), { numRuns: 100 });
});

test("only active non-owner reviewers with direct or delegated authority can decide", () =>
{
    fc.assert(fc.property(decision, fc.boolean(), fc.boolean(), fc.boolean(), fc.boolean(), fc.boolean(),
        (action, owner, assigned, delegated, active, reviewer) =>
        {
            const state = decisionState(["slot"]);
            const actorId = owner ? "owner" : "actor";
            state.context = {
                ...state.context, actorId, assignedReviewerId: assigned ? actorId : "other",
                delegationValid: delegated, roles: reviewer ? ["REVIEWER"] : ["REQUESTER"], isActive: active,
            };
            const decide = () => decideTransition(state, "slot", { decision: action, expectedVersion: 0, reason: "Missing information" });
            if (owner) expect(decide).toThrow("SELF_APPROVAL_FORBIDDEN");
            else if (!assigned && !delegated) expect(decide).toThrow("NOT_FOUND");
            else if (!active || !reviewer) expect(decide).toThrow("FORBIDDEN");
            else expect(decide().stageComplete).toBe(true);
        }), { numRuns: 100 });
});

test("stale snapshots and terminal requests reject every decision", () =>
{
    fc.assert(fc.property(decision, fc.nat(1000), (action, version) =>
    {
        const state = decisionState(["slot"]);
        for (const stale of [
            { currentCycleId: "replacement" }, { cycleIsActive: false }, { submittedRevisionId: "replacement" },
            { slotVersion: version + 1 }, { slotStatus: "APPROVED" }, { stageStatus: "COMPLETED" },
            { requestStatus: "APPROVED" }, { requestStatus: "REJECTED" }, { requestStatus: "WITHDRAWN" },
        ])
        {
            const snapshot = { ...state, context: { ...state.context, slotVersion: version, ...stale } };
            expect(() => decideTransition(snapshot, "slot", {
                decision: action, expectedVersion: version, reason: "Missing information",
            })).toThrow("APPROVAL_TASK_STALE");
        }
    }), { numRuns: 100 });
});
