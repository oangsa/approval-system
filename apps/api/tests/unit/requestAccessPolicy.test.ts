import { describe, expect, it } from "vitest";
import type { RequestDetail, UserRole } from "@workflow/contracts";
import type { IActor } from "../../src/Domains/Identity/Identity";
import {
    RequestAccessPolicy,
    type IRequestAccessContext,
} from "../../src/Domains/Requests/RequestAccessPolicy";
import { RequestError } from "../../src/Domains/Requests/RequestRules";

const NOW = new Date("2026-11-28T06:00:00.000Z");
const OWNER_ID = "10000000-0000-4000-8000-000000000001";
const REVIEWER_ACTIONABLE_ID = "10000000-0000-4000-8000-000000000002";
const REVIEWER_WAITING_ID = "10000000-0000-4000-8000-000000000003";
const DELEGATE_ID = "10000000-0000-4000-8000-000000000004";
const HISTORIC_REVIEWER_ID = "10000000-0000-4000-8000-000000000005";
const FOREIGN_REQUESTER_ID = "10000000-0000-4000-8000-000000000006";
const ADMIN_ID = "10000000-0000-4000-8000-000000000007";
const REQUEST_ID = "20000000-0000-4000-8000-000000000001";
const WORKING_REVISION_ID = "30000000-0000-4000-8000-000000000001";
const SUBMITTED_REVISION_ID = "30000000-0000-4000-8000-000000000002";

function makeActor(id: string, roles: readonly UserRole[], isActive = true): IActor
{
    return {
        account: {
            id,
            email: `${id}@example.test`,
            displayName: `User ${id}`,
            passwordHash: "hash",
            isActive,
            authVersion: 1,
            createdAt: NOW,
            updatedAt: NOW,
        },
        family: {
            id: "40000000-0000-4000-8000-000000000001",
            userId: id,
            authVersion: 1,
            createdAt: NOW,
            expiresAt: new Date(NOW.getTime() + 3600_000),
            revokedAt: null,
        },
        roles,
        department: null,
    };
}

function makeRequestContext(overrides: Partial<IRequestAccessContext> = {}): IRequestAccessContext
{
    return {
        requestId: REQUEST_ID,
        requesterId: OWNER_ID,
        status: "PENDING",
        workingRevisionId: null,
        submittedRevisionId: SUBMITTED_REVISION_ID,
        now: NOW,
        currentApprovers: [
            { reviewerId: REVIEWER_ACTIONABLE_ID, status: "ACTIONABLE" },
            {
                reviewerId: REVIEWER_WAITING_ID,
                status: "WAITING",
                delegation: {
                    delegateId: DELEGATE_ID,
                    expiresAt: new Date(NOW.getTime() + 60_000),
                    revokedAt: null,
                },
            },
            { reviewerId: HISTORIC_REVIEWER_ID, status: "APPROVED" },
        ],
        ...overrides,
    };
}

describe("RequestAccessPolicy", () =>
{
    it("ACC-UT-01 allows owner in all statuses and current ACTIONABLE/WAITING/active-delegate reviewers only on PENDING", () =>
    {
        const owner = makeActor(OWNER_ID, ["REQUESTER"]);
        const actionableReviewer = makeActor(REVIEWER_ACTIONABLE_ID, ["REVIEWER"]);
        const waitingReviewer = makeActor(REVIEWER_WAITING_ID, ["REVIEWER"]);
        const activeDelegate = makeActor(DELEGATE_ID, ["REVIEWER"]);

        const allStatuses: RequestDetail["status"][] = ["DRAFT", "PENDING", "RETURNED", "APPROVED", "REJECTED", "WITHDRAWN"];
        for (const status of allStatuses)
        {
            const context = makeRequestContext({
                status,
                workingRevisionId: status === "DRAFT" || status === "RETURNED" ? WORKING_REVISION_ID : null,
            });
            expect(RequestAccessPolicy.CanReadCurrentRequest(owner, context)).toBe(true);
            expect(RequestAccessPolicy.CanPostComment(owner, context)).toBe(true);
            expect(
                RequestAccessPolicy.CanDownloadAttachment(owner, context, {
                    revisionId: WORKING_REVISION_ID,
                    submittedAt: null,
                }),
            ).toBe(true);
            expect(
                RequestAccessPolicy.CanDownloadAttachment(owner, context, {
                    revisionId: SUBMITTED_REVISION_ID,
                    submittedAt: NOW,
                }),
            ).toBe(true);

            const expectedReviewerAllowed = status === "PENDING";
            expect(RequestAccessPolicy.CanReadCurrentRequest(actionableReviewer, context)).toBe(expectedReviewerAllowed);
            expect(RequestAccessPolicy.CanPostComment(actionableReviewer, context)).toBe(expectedReviewerAllowed);
            expect(RequestAccessPolicy.CanReadCurrentRequest(waitingReviewer, context)).toBe(expectedReviewerAllowed);
            expect(RequestAccessPolicy.CanPostComment(waitingReviewer, context)).toBe(expectedReviewerAllowed);
            expect(RequestAccessPolicy.CanReadCurrentRequest(activeDelegate, context)).toBe(expectedReviewerAllowed);
            expect(RequestAccessPolicy.CanPostComment(activeDelegate, context)).toBe(expectedReviewerAllowed);
        }

        const pendingContext = makeRequestContext({ status: "PENDING" });
        expect(
            RequestAccessPolicy.CanDownloadAttachment(actionableReviewer, pendingContext, {
                revisionId: SUBMITTED_REVISION_ID,
                submittedAt: NOW,
            }),
        ).toBe(true);
        expect(
            RequestAccessPolicy.CanDownloadAttachment(actionableReviewer, pendingContext, {
                revisionId: WORKING_REVISION_ID,
                submittedAt: null,
            }),
        ).toBe(false);

        const expiredDelegateContext = makeRequestContext({
            status: "PENDING",
            currentApprovers: [
                {
                    reviewerId: REVIEWER_WAITING_ID,
                    status: "ACTIONABLE",
                    delegation: {
                        delegateId: DELEGATE_ID,
                        expiresAt: NOW,
                        revokedAt: null,
                    },
                },
            ],
        });
        expect(RequestAccessPolicy.CanReadCurrentRequest(activeDelegate, expiredDelegateContext)).toBe(false);
        expect(RequestAccessPolicy.CanPostComment(activeDelegate, expiredDelegateContext)).toBe(false);

        const revokedDelegateContext = makeRequestContext({
            status: "PENDING",
            currentApprovers: [
                {
                    reviewerId: REVIEWER_WAITING_ID,
                    status: "ACTIONABLE",
                    delegation: {
                        delegateId: DELEGATE_ID,
                        expiresAt: new Date(NOW.getTime() + 60_000),
                        revokedAt: NOW,
                    },
                },
            ],
        });
        expect(RequestAccessPolicy.CanReadCurrentRequest(activeDelegate, revokedDelegateContext)).toBe(false);
    });

    it("ACC-UT-02 denies historic-only reviewers, foreign requesters, unrelated admins, and owners without REQUESTER role", () =>
    {
        const context = makeRequestContext({ status: "PENDING" });
        const draftContext = makeRequestContext({
            status: "DRAFT",
            workingRevisionId: WORKING_REVISION_ID,
            submittedRevisionId: null,
            currentApprovers: [],
        });
        const returnedContext = makeRequestContext({
            status: "RETURNED",
            workingRevisionId: WORKING_REVISION_ID,
            currentApprovers: [{ reviewerId: HISTORIC_REVIEWER_ID, status: "RETURNED" }],
        });

        const historicReviewer = makeActor(HISTORIC_REVIEWER_ID, ["REVIEWER"]);
        const foreignRequester = makeActor(FOREIGN_REQUESTER_ID, ["REQUESTER"]);
        const unrelatedReviewer = makeActor("10000000-0000-4000-8000-000000000099", ["REVIEWER"]);
        const unrelatedAdmin = makeActor(ADMIN_ID, ["ADMINISTRATOR"]);
        const currentReviewer = makeActor(REVIEWER_ACTIONABLE_ID, ["REVIEWER"]);
        const ownerWithoutRequester = makeActor(OWNER_ID, ["REVIEWER"]);
        const disabledOwner = makeActor(OWNER_ID, ["REQUESTER"], false);
        const activeOwner = makeActor(OWNER_ID, ["REQUESTER"]);

        for (const deniedActor of [
            historicReviewer,
            foreignRequester,
            unrelatedReviewer,
            unrelatedAdmin,
            disabledOwner,
        ])
        {
            expect(RequestAccessPolicy.CanReadCurrentRequest(deniedActor, context)).toBe(false);
            expect(RequestAccessPolicy.CanPostComment(deniedActor, context)).toBe(false);
            expect(RequestAccessPolicy.CanMutateWorkingAttachment(deniedActor, draftContext)).toBe(false);
            expect(
                RequestAccessPolicy.CanDownloadAttachment(deniedActor, context, {
                    revisionId: SUBMITTED_REVISION_ID,
                    submittedAt: NOW,
                }),
            ).toBe(false);
        }

        // Active owner whose REQUESTER role was revoked retains read-only visibility of their own request
        // (matching B03 availableActions: []) while write operations remain forbidden.
        expect(RequestAccessPolicy.CanReadCurrentRequest(ownerWithoutRequester, context)).toBe(true);
        expect(RequestAccessPolicy.CanReadWorkingAttachments(ownerWithoutRequester, draftContext)).toBe(true);
        expect(RequestAccessPolicy.CanReadWorkingAttachments(currentReviewer, draftContext)).toBe(false);
        expect(RequestAccessPolicy.CanReadWorkingAttachments(disabledOwner, draftContext)).toBe(false);
        expect(RequestAccessPolicy.CanPostComment(ownerWithoutRequester, context)).toBe(false);
        expect(() => RequestAccessPolicy.AssertCanPostComment(ownerWithoutRequester, context)).toThrowError(
            expect.objectContaining<Partial<RequestError>>({ code: "FORBIDDEN" }),
        );
        expect(RequestAccessPolicy.CanMutateWorkingAttachment(ownerWithoutRequester, draftContext)).toBe(false);

        expect(RequestAccessPolicy.CanReadCurrentRequest(historicReviewer, returnedContext)).toBe(false);
        expect(RequestAccessPolicy.CanMutateWorkingAttachment(currentReviewer, draftContext)).toBe(false);
        expect(() => RequestAccessPolicy.AssertCanMutateWorkingAttachment(currentReviewer, draftContext)).toThrowError(
            expect.objectContaining<Partial<RequestError>>({ code: "NOT_FOUND" }),
        );
        expect(() => RequestAccessPolicy.AssertCanMutateWorkingAttachment(foreignRequester, draftContext)).toThrowError(
            expect.objectContaining<Partial<RequestError>>({ code: "NOT_FOUND" }),
        );
        expect(() => RequestAccessPolicy.AssertCanMutateWorkingAttachment(unrelatedAdmin, draftContext)).toThrowError(
            expect.objectContaining<Partial<RequestError>>({ code: "NOT_FOUND" }),
        );
        expect(() => RequestAccessPolicy.AssertCanMutateWorkingAttachment(ownerWithoutRequester, draftContext)).toThrowError(
            expect.objectContaining<Partial<RequestError>>({ code: "FORBIDDEN" }),
        );
        expect(() => RequestAccessPolicy.AssertCanMutateWorkingAttachment(disabledOwner, draftContext)).toThrowError(
            expect.objectContaining<Partial<RequestError>>({ code: "FORBIDDEN" }),
        );

        expect(RequestAccessPolicy.CanMutateWorkingAttachment(activeOwner, draftContext)).toBe(true);
        expect(RequestAccessPolicy.CanMutateWorkingAttachment(activeOwner, returnedContext)).toBe(true);
        expect(RequestAccessPolicy.CanMutateWorkingAttachment(activeOwner, context)).toBe(false);
        expect(() => RequestAccessPolicy.AssertCanMutateWorkingAttachment(activeOwner, context)).toThrowError(
            expect.objectContaining<Partial<RequestError>>({ code: "INVALID_REQUEST_TRANSITION" }),
        );
        expect(() =>
            RequestAccessPolicy.AssertCanMutateWorkingAttachment(
                activeOwner,
                makeRequestContext({ status: "DRAFT", workingRevisionId: null }),
            ),
        ).toThrowError(expect.objectContaining<Partial<RequestError>>({ code: "INVALID_REQUEST_TRANSITION" }));
    });

    it("ACC-UT-03 denies unrelated reviewers and owner-delegates from inheriting another user's delegation", () =>
    {
        const unrelatedReviewer = makeActor("10000000-0000-4000-8000-000000000099", ["REVIEWER"]);
        const ownerWithReviewerRole = makeActor(OWNER_ID, ["REQUESTER", "REVIEWER"]);
        const activeDelegate = makeActor(DELEGATE_ID, ["REVIEWER"]);
        const originalReviewer = makeActor(REVIEWER_WAITING_ID, ["REVIEWER"]);

        const context = makeRequestContext({
            status: "PENDING",
            currentApprovers: [
                {
                    reviewerId: REVIEWER_WAITING_ID,
                    status: "ACTIONABLE",
                    delegation: {
                        delegateId: DELEGATE_ID,
                        expiresAt: new Date(NOW.getTime() + 60_000),
                        revokedAt: null,
                    },
                },
                {
                    reviewerId: REVIEWER_ACTIONABLE_ID,
                    status: "WAITING",
                    delegation: {
                        delegateId: OWNER_ID,
                        expiresAt: new Date(NOW.getTime() + 60_000),
                        revokedAt: null,
                    },
                },
            ],
        });

        expect(RequestAccessPolicy.CanReadCurrentRequest(unrelatedReviewer, context)).toBe(false);
        expect(RequestAccessPolicy.CanPostComment(unrelatedReviewer, context)).toBe(false);
        expect(
            RequestAccessPolicy.CanDownloadAttachment(unrelatedReviewer, context, {
                revisionId: SUBMITTED_REVISION_ID,
                submittedAt: NOW,
            }),
        ).toBe(false);

        expect(RequestAccessPolicy.CanReadCurrentRequest(activeDelegate, context)).toBe(true);
        expect(RequestAccessPolicy.CanPostComment(activeDelegate, context)).toBe(true);
        expect(RequestAccessPolicy.CanReadCurrentRequest(originalReviewer, context)).toBe(true);
        expect(RequestAccessPolicy.CanPostComment(originalReviewer, context)).toBe(true);

        // Owner cannot gain reviewer-slot access via delegation even if they hold REVIEWER role
        expect(RequestAccessPolicy.CanReadCurrentRequest(ownerWithReviewerRole, context)).toBe(true);
        const ownerWithoutRequester = makeActor(OWNER_ID, ["REVIEWER"]);
        expect(RequestAccessPolicy.CanPostComment(ownerWithoutRequester, context)).toBe(false);
    });

    it("ACC-UT-04 denies future, expired, revoked, inactive, and non-REVIEWER delegations", () =>
    {
        const activeDelegate = makeActor(DELEGATE_ID, ["REVIEWER"]);
        const delegateWithoutReviewerRole = makeActor(DELEGATE_ID, ["REQUESTER"]);
        const inactiveDelegate = makeActor(DELEGATE_ID, ["REVIEWER"], false);

        const futureContext = makeRequestContext({
            status: "PENDING",
            currentApprovers: [
                {
                    reviewerId: REVIEWER_WAITING_ID,
                    status: "ACTIONABLE",
                    delegation: {
                        delegateId: DELEGATE_ID,
                        startsAt: new Date(NOW.getTime() + 1_000),
                        expiresAt: new Date(NOW.getTime() + 60_000),
                        revokedAt: null,
                    },
                },
            ],
        });
        expect(RequestAccessPolicy.CanReadCurrentRequest(activeDelegate, futureContext)).toBe(false);
        expect(RequestAccessPolicy.CanPostComment(activeDelegate, futureContext)).toBe(false);

        const expiredContext = makeRequestContext({
            status: "PENDING",
            currentApprovers: [
                {
                    reviewerId: REVIEWER_WAITING_ID,
                    status: "ACTIONABLE",
                    delegation: {
                        delegateId: DELEGATE_ID,
                        startsAt: new Date(NOW.getTime() - 60_000),
                        expiresAt: NOW,
                        revokedAt: null,
                    },
                },
            ],
        });
        expect(RequestAccessPolicy.CanReadCurrentRequest(activeDelegate, expiredContext)).toBe(false);

        const revokedContext = makeRequestContext({
            status: "PENDING",
            currentApprovers: [
                {
                    reviewerId: REVIEWER_WAITING_ID,
                    status: "ACTIONABLE",
                    delegation: {
                        delegateId: DELEGATE_ID,
                        startsAt: new Date(NOW.getTime() - 60_000),
                        expiresAt: new Date(NOW.getTime() + 60_000),
                        revokedAt: NOW,
                    },
                },
            ],
        });
        expect(RequestAccessPolicy.CanReadCurrentRequest(activeDelegate, revokedContext)).toBe(false);

        const validContext = makeRequestContext({ status: "PENDING" });
        expect(RequestAccessPolicy.CanReadCurrentRequest(delegateWithoutReviewerRole, validContext)).toBe(false);
        expect(RequestAccessPolicy.CanPostComment(delegateWithoutReviewerRole, validContext)).toBe(false);
        expect(RequestAccessPolicy.CanReadCurrentRequest(inactiveDelegate, validContext)).toBe(false);
        expect(RequestAccessPolicy.CanPostComment(inactiveDelegate, validContext)).toBe(false);
    });

    it("ACC-UT-05 denies previous-cycle, decided-slot, and reassigned-slot delegates", () =>
    {
        const activeDelegate = makeActor(DELEGATE_ID, ["REVIEWER"]);
        const nonActionableStatuses = ["APPROVED", "REJECTED", "RETURNED", "CANCELLED"] as const;

        for (const slotStatus of nonActionableStatuses)
        {
            const context = makeRequestContext({
                status: "PENDING",
                currentApprovers: [
                    {
                        reviewerId: REVIEWER_WAITING_ID,
                        status: slotStatus,
                        delegation: {
                            delegateId: DELEGATE_ID,
                            expiresAt: new Date(NOW.getTime() + 60_000),
                            revokedAt: null,
                        },
                    },
                ],
            });
            expect(RequestAccessPolicy.CanReadCurrentRequest(activeDelegate, context)).toBe(false);
            expect(RequestAccessPolicy.CanPostComment(activeDelegate, context)).toBe(false);
        }

        // Previous-cycle / reassigned slot no longer present in currentApprovers
        const reassignedContext = makeRequestContext({
            status: "PENDING",
            currentApprovers: [
                {
                    reviewerId: REVIEWER_ACTIONABLE_ID,
                    status: "ACTIONABLE",
                    delegation: null,
                },
            ],
        });
        expect(RequestAccessPolicy.CanReadCurrentRequest(activeDelegate, reassignedContext)).toBe(false);
        expect(RequestAccessPolicy.CanPostComment(activeDelegate, reassignedContext)).toBe(false);
    });
});
