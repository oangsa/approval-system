import { z } from "zod";
import { adminApprovalTaskSearchSchema } from "@workflow/contracts";
import { dateRangeParams } from "~/components/navigation/useRecoverableSearchParams";
import { bangkokInputToUtc } from "~/services/reviewerManagementService";
const dueRange = dateRangeParams("dueFrom", "dueTo");
export const adminTaskQueryGroups = ["page", "status", "stage", "reviewer", dueRange, "search", "sort", "overdue", "taskId"] as const;
const allowed = new Set<string>(adminTaskQueryGroups.flatMap((group) => typeof group === "string" ? [group] : group.names));

export function buildAdminTaskQuery(params: URLSearchParams)
{
    for (const key of params.keys()) if (!allowed.has(key) || params.getAll(key).length !== 1) throw new Error("Invalid routing filters");
    if (params.has("taskId")) z.uuid().parse(params.get("taskId"));
    if (params.get("dueFrom") && params.get("dueTo") && bangkokInputToUtc(params.get("dueFrom")!) > bangkokInputToUtc(params.get("dueTo")!)) throw new Error("Due range start must be on or before its end");
    const search = [
        ...(params.get("status") ? [{ name: "status", condition: "EQUAL", value: params.get("status") }] : []),
        ...(params.get("stage") ? [{ name: "stageNumber", condition: "EQUAL", value: Number(params.get("stage")) }] : []),
        ...(params.get("reviewer") ? [{ name: "assignedReviewerId", condition: "EQUAL", value: params.get("reviewer") }] : []),
        ...(params.has("overdue") ? [{ name: "overdue", condition: "EQUAL", value: params.get("overdue") === "true" ? true : params.get("overdue") === "false" ? false : null }] : []),
        ...(params.get("dueFrom") ? [{ name: "dueAt", condition: "GREATEROREQUAL", value: bangkokInputToUtc(params.get("dueFrom")!) }] : []),
        ...(params.get("dueTo") ? [{ name: "dueAt", condition: "LESSEROREQUAL", value: bangkokInputToUtc(params.get("dueTo")!) }] : []),
    ];
    const term = params.get("search")?.trim();
    return adminApprovalTaskSearchSchema.parse({ pageNumber: Number(params.get("page") ?? 1), search, orderBy: params.get("sort") ?? "dueAt asc", ...(term ? { searchTerm: { name: "requestNumber", value: term } } : {}) });
}


export function parseAdminTaskUrl(params: URLSearchParams)
{
    try
    {
        return buildAdminTaskQuery(params);
    }
    catch (error)
    {
        if (error instanceof Error) return null;
        throw error;
    }
}
