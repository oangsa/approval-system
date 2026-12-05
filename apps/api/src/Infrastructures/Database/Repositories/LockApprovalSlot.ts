import { asc, eq, inArray } from "drizzle-orm";
import { ApprovalTaskError } from "../../../Domains/Approvals/ApprovalTaskRules";
import type { Database } from "../Database";
import { approvalCycles, approvalSlots, approvalStages, requests } from "../schema";

type Transaction = Parameters<Parameters<Database["connection"]["transaction"]>[0]>[0];
export async function lockApprovalSlot(db: Transaction, taskId: string)
{
    const target = (await db.select({ requestId: approvalCycles.requestId, cycleId: approvalCycles.id }).from(approvalSlots).innerJoin(approvalStages, eq(approvalSlots.stageId, approvalStages.id)).innerJoin(approvalCycles, eq(approvalStages.cycleId, approvalCycles.id)).where(eq(approvalSlots.id, taskId)))[0];
    if (!target) throw new ApprovalTaskError("NOT_FOUND");
    const request = (await db.select().from(requests).where(eq(requests.id, target.requestId)).for("update"))[0]!;
    const cycle = (await db.select().from(approvalCycles).where(eq(approvalCycles.id, target.cycleId)).for("update"))[0]!;
    const stages = await db.select().from(approvalStages).where(eq(approvalStages.cycleId, cycle.id)).orderBy(asc(approvalStages.stageNumber)).for("update");
    const slots = await db.select().from(approvalSlots).where(inArray(approvalSlots.stageId, stages.map((stage) => stage.id))).orderBy(asc(approvalSlots.id)).for("update");
    const slot = slots.find((item) => item.id === taskId)!;
    const stage = stages.find((item) => item.id === slot.stageId)!;
    return { request, cycle, stages, slots, slot, stage };
}
