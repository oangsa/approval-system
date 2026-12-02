import { z } from "zod";
import { searchApprovalTasks } from "./approvalTaskService";
import { requestApi } from "~/api/requests";
import { adminApprovalTaskSearchSchema, bulkDecisionRequestSchema, createDelegationSchema, delegationCandidateSearchSchema, delegationSearchSchema, reassignTaskSchema, type ReassignTask } from "@workflow/contracts";
import { reviewerManagementApi } from "~/api/reviewerManagement";
import { isApiFailure } from "~/api/errors";
export function searchAdminTasks(input: unknown, signal?: AbortSignal, generation?: number)
{
    return reviewerManagementApi.adminSearch(adminApprovalTaskSearchSchema.parse(input), signal, generation);
}
export function searchDelegations(input: unknown, signal?: AbortSignal, generation?: number)
{
    return reviewerManagementApi.delegations(delegationSearchSchema.parse(input), signal, generation);
}
export function searchDelegationCandidates(input: unknown, signal?: AbortSignal, generation?: number)
{
    return reviewerManagementApi.candidates(delegationCandidateSearchSchema.parse(input), signal, generation);
}
export function createDelegation(input: unknown, key: string, generation: number)
{
    return reviewerManagementApi.create(createDelegationSchema.parse(input), key, generation);
}
export function revokeDelegation(id: string, expectedVersion: number, generation: number)
{
    return reviewerManagementApi.revoke(id, expectedVersion, generation);
}
export class ReviewerMutationAttempt
{
    private attempt: { payload: string; key: string } | null = null;
    private Key(payload: unknown, generation: number): string
    {
        const serialized = JSON.stringify([generation, payload]);
        if (serialized !== this.attempt?.payload) this.attempt = { payload: serialized, key: crypto.randomUUID() };
        return this.attempt!.key;
    }
    public Reassign(id: string, input: ReassignTask, generation: number)
    {
        const body = reassignTaskSchema.parse(input);
        return reviewerManagementApi.reassign(id, body, this.Key([id, body], generation), generation);
    }
    public Bulk(input: unknown, generation: number)
    {
        const body = bulkDecisionRequestSchema.parse(input);
        return reviewerManagementApi.bulk(body, this.Key(body, generation), generation);
    }
}
export function reviewerFailure(error: unknown): string
{
    if (isApiFailure(error))
    {
        if (error.status === 409) return "This record changed. Refresh and review before trying again.";
        if ([401, 403, 404].includes(error.status ?? 0)) return "This action is no longer available for your account.";
        if (error.code === "ASSIGNMENT_NOT_ELIGIBLE") return "Reviewer is no longer eligible. Choose another reviewer.";
        return error.message;
    }
    return "Could not complete this action. Please try again.";
}
export function bangkokInputToUtc(value: string): string
{
    const local = z.iso.datetime({ local: true, precision: -1 }).parse(value);
    const date = new Date(`${local}:00+07:00`);
    if (Number.isNaN(date.getTime())) throw new Error("Choose a valid Bangkok date and time.");
    return date.toISOString();
}
export function formatReviewerTime(value: string | null): string
{
    return value ? new Intl.DateTimeFormat("en-GB", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Bangkok" }).format(new Date(value)) + " (Bangkok)" : "Not started";
}

export async function loadDelegationTasks(pageNumber: number, signal: AbortSignal, generation: number)
{
    const result = await searchApprovalTasks({ pageNumber, pageSize: 10, search: [], orderBy: "dueAt asc" }, signal, generation);
    const labels = await Promise.all(result.items.map(async (task) =>
    {
        try
        {
            const detail = await requestApi.read(task.requestId, signal, generation);
            return [task.id, detail.requestNumber ?? "Submitted request"] as const;
        }
        catch
        {
            return [task.id, "Request details unavailable"] as const;
        }
    }));
    return { ...result, labels: Object.fromEntries(labels) };
}
