import type { AdminApprovalTaskSearch, AdminApprovalTaskSummary, ApprovalTask, CreateDelegation, DelegationCandidate, DelegationCandidateSearch, DelegationSearch, IPageResult, ReassignTask } from "@workflow/contracts";
import type { IActor } from "../Identity/Identity";
import type { IAssignmentScope, IDelegationRecord } from "./AssignmentRules";

export interface IReassignmentTarget
{
    task: ApprovalTask; requesterId: string; current: boolean; decided: boolean;
}
export interface IAssignmentRepository
{
    CurrentActor(actor: IActor): Promise<IActor>;
    AdminSearch(query: AdminApprovalTaskSearch): Promise<IPageResult<AdminApprovalTaskSummary>>;
    Replay(actorId: string, taskId: string, key: string, hash: string): Promise<ApprovalTask | null>;
    Lock(taskId: string): Promise<IReassignmentTarget>;
    Eligible(userId: string): Promise<boolean>;
    Reassign(actorId: string, target: IReassignmentTarget, body: ReassignTask, key: string, hash: string): Promise<ApprovalTask>;
    OwnScope(actorId: string, ids?: string[]): Promise<IAssignmentScope[]>;
    Candidates(actorId: string, query: DelegationCandidateSearch, slots: IAssignmentScope[]): Promise<IPageResult<DelegationCandidate>>;
    ReplayDelegation(actorId: string, key: string, hash: string): Promise<import("@workflow/contracts").DelegationDTO | null>;
    Create(record: IDelegationRecord, body: CreateDelegation, key: string, hash: string, response: import("@workflow/contracts").DelegationDTO): Promise<void>;
    Search(actorId: string, query: DelegationSearch): Promise<IPageResult<import("@workflow/contracts").DelegationDTO>>;
    Delegation(id: string): Promise<IDelegationRecord | null>;
    Revoke(record: IDelegationRecord, actorId: string, now: Date): Promise<IDelegationRecord>;
}
export interface IAssignmentUnitOfWork
{
    Run<T>(operation: (repository: IAssignmentRepository) => Promise<T>): Promise<T>;
}
