import { createHash, randomUUID } from "node:crypto";
import { adminApprovalTaskSearchSchema, createDelegationSchema, delegationCandidateSearchSchema, delegationSearchSchema, reassignTaskSchema, type AdminApprovalTaskSearch, type CreateDelegation, type DelegationCandidateSearch, type DelegationSearch, type ReassignTask } from "@workflow/contracts";
import { ApprovalTaskError } from "../../Domains/Approvals/ApprovalTaskRules";
import { assertDelegation, assertReviewer, delegationDto, type IDelegationRecord } from "../../Domains/Assignments/AssignmentRules";
import type { IAssignmentUnitOfWork } from "../../Domains/Assignments/Ports";
import type { IActor } from "../../Domains/Identity/Identity";

export class AssignmentService
{
    constructor(private readonly unit: IAssignmentUnitOfWork)
    {}
    public AdminSearch(actor: IActor, query: AdminApprovalTaskSearch)
    {
        return this.unit.Run(async (repository) =>
        {
            const current = await repository.CurrentActor(actor);
            if (!current.roles.includes("ADMINISTRATOR")) throw new ApprovalTaskError("FORBIDDEN");
            return repository.AdminSearch(adminApprovalTaskSearchSchema.parse(query));
        });
    }
    public Reassign(actor: IActor, taskId: string, input: ReassignTask, key: string)
    {
        return this.unit.Run(async (repository) =>
        {
            const current = await repository.CurrentActor(actor);
            if (!current.roles.includes("ADMINISTRATOR")) throw new ApprovalTaskError("FORBIDDEN");
            const body = reassignTaskSchema.parse(input);
            const hash = createHash("sha256").update(JSON.stringify([body.reviewerId, body.reason, body.expectedVersion])).digest("hex");
            const replay = await repository.Replay(current.account.id, taskId, key, hash);
            if (replay) return replay;
            const target = await repository.Lock(taskId);
            if (!target.current || target.decided || !["WAITING", "ACTIONABLE"].includes(target.task.status) || target.task.version !== body.expectedVersion) throw new ApprovalTaskError("APPROVAL_TASK_STALE");
            if (body.reviewerId === target.requesterId || body.reviewerId === target.task.assignedReviewer.id || !await repository.Eligible(body.reviewerId)) throw new ApprovalTaskError("ASSIGNMENT_NOT_ELIGIBLE");
            return repository.Reassign(current.account.id, target, body, key, hash);
        });
    }
    public Candidates(actor: IActor, input: DelegationCandidateSearch)
    {
        return this.unit.Run(async (repository) =>
        {
            const current = await repository.CurrentActor(actor);
            assertReviewer(current);
            const query = delegationCandidateSearchSchema.parse(input);
            const slots = await repository.OwnScope(current.account.id, query.scope.taskIds);
            if (query.scope.taskIds && slots.length !== query.scope.taskIds.length) throw new ApprovalTaskError("ASSIGNMENT_NOT_ELIGIBLE");
            return repository.Candidates(current.account.id, query, slots);
        });
    }
    public Create(actor: IActor, input: CreateDelegation, key: string)
    {
        return this.unit.Run(async (repository) =>
        {
            const current = await repository.CurrentActor(actor);
            assertReviewer(current);
            const parsed = createDelegationSchema.safeParse(input);
            if (!parsed.success) throw new ApprovalTaskError("VALIDATION_ERROR");
            const body = {
                delegateUserId: parsed.data.delegateUserId,
                startsAt: new Date(parsed.data.startsAt).toISOString(),
                endsAt: new Date(parsed.data.endsAt).toISOString(),
                scope: parsed.data.scope.taskIds ? { taskIds: [...parsed.data.scope.taskIds].sort() } : {},
            };
            const hash = createHash("sha256").update(JSON.stringify([body.delegateUserId, body.startsAt, body.endsAt, body.scope.taskIds ?? null])).digest("hex");
            const replay = await repository.ReplayDelegation(current.account.id, key.toLowerCase(), hash);
            if (replay) return replay;
            const slots = await repository.OwnScope(current.account.id, body.scope.taskIds);
            const eligible = await repository.Eligible(body.delegateUserId);
            const now = new Date();
            assertDelegation(body, current.account.id, eligible, slots, now);
            const record: IDelegationRecord = { id: randomUUID(), originalReviewerId: current.account.id, delegateUserId: body.delegateUserId, startsAt: new Date(body.startsAt), endsAt: new Date(body.endsAt), taskIds: body.scope.taskIds ?? null, revokedAt: null, version: 0 };
            const response = delegationDto(record, now);
            await repository.Create(record, body, key.toLowerCase(), hash, response);
            return response;
        });
    }
    public Search(actor: IActor, query: DelegationSearch)
    {
        return this.unit.Run(async (repository) =>
        {
            const current = await repository.CurrentActor(actor);
            assertReviewer(current);
            return repository.Search(current.account.id, delegationSearchSchema.parse(query));
        });
    }
    public Revoke(actor: IActor, id: string, expectedVersion: number)
    {
        return this.unit.Run(async (repository) =>
        {
            const current = await repository.CurrentActor(actor);
            const record = await repository.Delegation(id);
            if (!record || record.originalReviewerId !== current.account.id && !current.roles.includes("ADMINISTRATOR")) throw new ApprovalTaskError("NOT_FOUND");
            if (record.version !== expectedVersion || record.revokedAt) throw new ApprovalTaskError("APPROVAL_TASK_STALE");
            return delegationDto(await repository.Revoke(record, current.account.id, new Date()));
        });
    }
}
