import { and, asc, eq, inArray, isNull, sql, type SQL } from "drizzle-orm";
import type { IDelegationContext } from "../../../Domains/Requests/RequestAccessPolicy";
import type { Database } from "../Database";
import { approvalSlots, reviewerDelegations, users, userRoles } from "../schema";

type Transaction = Parameters<Parameters<Database["connection"]["transaction"]>[0]>[0];
export function delegationAuthoritySql(actorId: string): SQL
{
    return sql`exists (select 1 from ${reviewerDelegations} d
        join ${users} grantor on grantor.id = d.original_reviewer_id and grantor.is_active
        where d.delegate_user_id = ${actorId} and d.original_reviewer_id = ${approvalSlots.reviewerId}
        and d.revoked_at is null and d.starts_at <= clock_timestamp() and clock_timestamp() < d.ends_at
        and (d.task_ids is null or ${approvalSlots.id} = any(d.task_ids))
        and exists(select 1 from ${userRoles} r where r.user_id = grantor.id and r.role_code = 'REVIEWER'))`;
}
export async function readSlotDelegations(db: Transaction, actorId: string | undefined, slots: readonly { id: string; reviewerId: string }[]): Promise<Map<string, IDelegationContext & { id: string }>>
{
    const result = new Map<string, IDelegationContext & { id: string }>();
    if (!actorId || !slots.length) return result;
    // Lock every candidate before evaluating time: a concurrent revoke must serialize.
    const grants = await db.select().from(reviewerDelegations).where(and(eq(reviewerDelegations.delegateUserId, actorId), inArray(reviewerDelegations.originalReviewerId, [...new Set(slots.map((slot) => slot.reviewerId))]), isNull(reviewerDelegations.revokedAt)))
        .orderBy(asc(reviewerDelegations.id)).for("share");
    const grantorIds = [...new Set(grants.map((grant) => grant.originalReviewerId))];
    const grantors = grantorIds.length ? await db.select({ id: users.id }).from(users).innerJoin(userRoles, and(eq(users.id, userRoles.userId), eq(userRoles.roleCode, "REVIEWER"))).where(and(inArray(users.id, grantorIds), eq(users.isActive, true))).orderBy(asc(users.id)).for("share", { of: users }) : [];
    const now = new Date();
    for (const slot of slots)
    {
        const grant = grants.find((item) => item.originalReviewerId === slot.reviewerId && grantors.some((grantor) => grantor.id === item.originalReviewerId) && item.startsAt <= now && now < item.endsAt && !item.revokedAt && (item.taskIds === null || item.taskIds.includes(slot.id)));
        if (grant) result.set(slot.id, { id: grant.id, delegateId: grant.delegateUserId, startsAt: grant.startsAt, expiresAt: grant.endsAt, revokedAt: grant.revokedAt });
    }
    return result;
}
