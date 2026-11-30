import { z } from "zod";
import { adminApprovalTaskSummarySchema, approvalTaskSchema, bulkDecisionResultSchema, delegationCandidateSchema, delegationSchema, type AdminApprovalTaskSearch, type BulkDecisionRequest, type CreateDelegation, type DelegationCandidateSearch, type DelegationSearch, type ReassignTask } from "@workflow/contracts";
import { httpFor, httpPageFor } from "./http";
export const reviewerManagementApi = {
    adminSearch: (body: AdminApprovalTaskSearch, signal?: AbortSignal, generation?: number) => httpPageFor("/v1/admin/approval-tasks/search", z.array(adminApprovalTaskSummarySchema), { method: "POST", body, signal, generation }),
    reassign: (id: string, body: ReassignTask, key: string, generation: number) => httpFor(`/v1/approval-tasks/${encodeURIComponent(id)}/reassign`, approvalTaskSchema, { method: "POST", body, headers: { "Idempotency-Key": key }, generation }),
    delegations: (body: DelegationSearch, signal?: AbortSignal, generation?: number) => httpPageFor("/v1/delegations/search", z.array(delegationSchema), { method: "POST", body, signal, generation }),
    candidates: (body: DelegationCandidateSearch, signal?: AbortSignal, generation?: number) => httpPageFor("/v1/delegations/eligible-reviewers/search", z.array(delegationCandidateSchema), { method: "POST", body, signal, generation }),
    create: (body: CreateDelegation, key: string, generation: number) => httpFor("/v1/delegations", delegationSchema, { method: "POST", body, headers: { "Idempotency-Key": key }, generation }),
    revoke: (id: string, expectedVersion: number, generation: number) => httpFor(`/v1/delegations/${encodeURIComponent(id)}/revoke`, delegationSchema, { method: "POST", body: { expectedVersion }, generation }),
    bulk: (body: BulkDecisionRequest, key: string, generation: number) => httpFor("/v1/approval-tasks/bulk-decisions", bulkDecisionResultSchema, { method: "POST", body, headers: { "Idempotency-Key": key }, generation }),
};
