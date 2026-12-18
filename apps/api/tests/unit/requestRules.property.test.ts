import type { RequestDetail } from "@workflow/contracts";
import * as fc from "fast-check";
import { expect, test } from "vitest";
import { RequestService } from "../../src/Applications/Requests/RequestService";
import { decideTransition } from "../../src/Domains/Approvals/DecisionRules";
import type { IActor } from "../../src/Domains/Identity/Identity";
import type { IRequestRepository } from "../../src/Domains/Requests/Ports";
import { assertWithdrawal, type IConfiguration } from "../../src/Domains/Requests/RequestRules";
import { seededDefinition } from "../../src/Infrastructures/Database/seedRequests";
import { decisionState } from "./decisionFixture";

type Status = RequestDetail["status"];
const status = fc.constantFrom("DRAFT", "RETURNED", "PENDING", "WITHDRAWN", "APPROVED", "REJECTED");
const commandsList = ["submit", "resubmit", "withdraw", "APPROVE", "REJECT", "RETURN"] as const;
const command = fc.constantFrom(...commandsList);
const department = { id: "department", code: "OPS", name: "Operations", isActive: true };
const now = new Date("2026-11-06T00:00:00Z");
const actor: IActor = {
    account: { id: "owner", email: "owner@example.test", displayName: "Owner", passwordHash: "unused", isActive: true, authVersion: 1, createdAt: now, updatedAt: now },
    family: { id: "family", userId: "owner", authVersion: 1, createdAt: now, expiresAt: new Date("2026-12-01"), revokedAt: null },
    roles: ["REQUESTER"], department,
};
const configuration: IConfiguration = {
    definition: seededDefinition, activeVersionId: seededDefinition.versionId, isEnabled: true, department,
    policies: [{ id: "policy", priority: 1, departmentId: null, minAmount: null, maxAmount: null,
        stages: [{ stageNumber: 1, reviewerAssignmentKeys: ["review"], slaBusinessMinutes: 480 }] }],
    assignments: [{ id: "mapping", assignmentKey: "review", reviewerId: "reviewer", displayName: "Reviewer", isEligible: true, version: 0 }],
    budgets: [],
};

function snapshot(state: Status, version: number): RequestDetail
{
    const revision = {
        id: "revision", revisionNumber: 1, formDefinitionVersionId: seededDefinition.versionId,
        fields: { category: "OPERATIONS" }, lineItems: [], amount: null, currency: null,
        submittedAt: null, submittedBy: null,
    };
    return {
        id: "request", requestNumber: null, typeId: seededDefinition.id, typeCode: seededDefinition.code,
        title: "Supplies", justification: "Restock", priority: "MEDIUM", status: state,
        requester: { id: "owner", displayName: "Owner", email: "owner@example.test", roles: ["REQUESTER"], isActive: true, department },
        department, revisionNumber: 1, currentCycleId: state === "PENDING" ? "cycle" : null,
        createdAt: now.toISOString(), updatedAt: now.toISOString(), submittedAt: null, version,
        workingRevision: state === "DRAFT" || state === "RETURNED" ? revision : null,
        submittedRevision: state === "DRAFT" ? null : { ...revision, submittedAt: now.toISOString(), submittedBy: "owner" },
        currentStageNumber: state === "PENDING" ? 1 : null, currentApprovers: [], availableActions: [],
    };
}

test("withdrawal requires a pending cycle, submitted revision and matching version", () =>
{
    fc.assert(fc.property(status, fc.nat(1000), fc.boolean(), fc.boolean(), (state, version, cycle, submitted) =>
    {
        const detail = snapshot(state, version);
        if (!cycle) detail.currentCycleId = null;
        if (!submitted) detail.submittedRevision = null;
        if (state === "PENDING" && cycle && submitted)
        {
            expect(() => assertWithdrawal(detail, version)).not.toThrow();
            expect(() => assertWithdrawal(detail, version + 1)).toThrow("REQUEST_STALE");
        }
        else
        {
            expect(() => assertWithdrawal(detail, version)).toThrow("INVALID_REQUEST_TRANSITION");
        }
    }), { numRuns: 100 });
});

const transitions: Record<Status, Partial<Record<(typeof commandsList)[number], Status>>> = {
    DRAFT: { submit: "PENDING" },
    RETURNED: { resubmit: "PENDING" },
    PENDING: { withdraw: "WITHDRAWN", APPROVE: "APPROVED", RETURN: "RETURNED", REJECT: "REJECTED" },
    APPROVED: {}, REJECTED: {}, WITHDRAWN: {},
};

test("command sequences follow the single-slot lifecycle and never reopen terminal requests", async () =>
{
    await fc.assert(fc.asyncProperty(status, fc.array(command, { minLength: 6, maxLength: 16 }), async (initial, commands) =>
    {
        let detail = snapshot(initial, 0);
        const unused = async (): Promise<never> =>
        {
            throw new Error("Unexpected repository call");
        };
        const repository: IRequestRepository = {
            CurrentActor: async () => actor,
            Read: async () => detail,
            Configuration: async () => configuration,
            Submit: async () =>
            {
                detail = snapshot("PENDING", detail.version + 1);
            },
            Withdraw: async () =>
            {
                detail = snapshot("WITHDRAWN", detail.version + 1);
            },
            Replay: unused, Complete: unused, AccessContext: unused, Revisions: unused, SubmittedRevision: unused,
            Search: unused, Create: unused, Patch: unused, Types: unused, TypeVersion: unused, Type: unused,
        };
        const service = new RequestService({ Run: (operation) => operation(repository) });
        let model: Status = initial;
        for (const action of commands)
        {
            const next: Status | undefined = transitions[model][action];
            const version = detail.version;
            if (action === "submit" || action === "resubmit" || action === "withdraw")
            {
                const result = service.Mutate(actor, action, detail.id, { expectedVersion: version });
                if (next) await expect(result).resolves.toMatchObject({ status: next });
                else await expect(result).rejects.toMatchObject({ code: "INVALID_REQUEST_TRANSITION" });
            }
            else
            {
                const state = decisionState(["review"]);
                state.context.requestStatus = detail.status;
                const decide = () => decideTransition(state, "review", {
                    decision: action, expectedVersion: 0, reason: "Missing information",
                });
                if (next) detail = snapshot(decide().requestStatus, version + 1);
                else expect(decide).toThrow("APPROVAL_TASK_STALE");
            }
            model = next ?? model;
            expect(detail.status).toBe(model);
            expect(detail.version).toBe(version + (next ? 1 : 0));
        }
    }), {
        numRuns: 100,
        examples: [["DRAFT", ["submit", "RETURN", "resubmit", "APPROVE", "withdraw", "submit"]]],
    });
});
