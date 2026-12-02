import { createHash } from "node:crypto";
import type { BulkDecisionItem, BulkDecisionRequest, BulkDecisionResult, DecisionRequest, TimelineQuery } from "@workflow/contracts";
import { bulkDecisionRequestSchema, decisionRequestSchema } from "@workflow/contracts";
import { ApprovalTaskError } from "../../Domains/Approvals/ApprovalTaskRules";
import { assertReviewer } from "../../Domains/Assignments/AssignmentRules";
import type { IActor } from "../../Domains/Identity/Identity";
import type { IDecisionRepository, IDecisionUnitOfWork } from "../../Domains/Approvals/DecisionPorts";
import { decideTransition } from "../../Domains/Approvals/DecisionRules";

export class DecisionService
{
    constructor(private readonly unit: IDecisionUnitOfWork)
    {}
    private async DecideInTransaction(repository: IDecisionRepository, actor: IActor, taskId: string, body: DecisionRequest, key: string)
    {
        const scope = `POST /api/v1/approval-tasks/${taskId}/decisions`;
        const hash = createHash("sha256").update(JSON.stringify([body.decision, body.reason ?? null, body.expectedVersion])).digest("hex");
        const replay = await repository.Replay(actor.account.id, scope, key, hash);
        if (replay) return replay;
        if (!decisionRequestSchema.safeParse(body).success) throw new ApprovalTaskError("VALIDATION_ERROR");
        const state = await repository.Lock(actor, taskId);
        const transition = decideTransition(state, taskId, body);
        const result = await repository.Save(actor.account.id, taskId, body, state, transition);
        await repository.Complete(actor.account.id, scope, key, hash, result);
        return result;
    }
    public Decide(actor: IActor, taskId: string, body: DecisionRequest, key: string)
    {
        return this.unit.Run(async (repository) => this.DecideInTransaction(repository, await repository.CurrentActor(actor), taskId, body, key));
    }
    public async Bulk(actor: IActor, input: BulkDecisionRequest, key: string, describeFailure: (error: ApprovalTaskError) => Extract<BulkDecisionItem, { ok: false }>["error"]): Promise<BulkDecisionResult>
    {
        const parsed = bulkDecisionRequestSchema.safeParse(input);
        if (!parsed.success) throw new ApprovalTaskError("VALIDATION_ERROR");
        const body = parsed.data;
        const hash = createHash("sha256").update(JSON.stringify(body.items.map((item) => [item.taskId, item.decision, item.reason ?? null, item.expectedVersion]))).digest("hex");
        await this.unit.Run(async (repository) =>
        {
            const current = await repository.CurrentActor(actor);
            assertReviewer(current);
            await repository.BeginBatch(current.account.id, key, hash);
        });
        const results: BulkDecisionItem[] = [];
        for (const [index, item] of body.items.entries())
        {
            const outcome = await this.unit.Run(async (repository) =>
            {
                const current = await repository.CurrentActor(actor);
                assertReviewer(current);
                const saved = await repository.Batch(current.account.id, key, hash);
                if (saved[index]) return saved[index];
                let result: BulkDecisionItem;
                try
                {
                    const digest = createHash("sha256").update(`bulk:${key}:${item.taskId}`).digest("hex");
                    const itemKey = `${digest.slice(0, 8)}-${digest.slice(8, 12)}-4${digest.slice(13, 16)}-8${digest.slice(17, 20)}-${digest.slice(20, 32)}`;
                    const { taskId, ...decision } = item;
                    const vote = await repository.Attempt(() => this.DecideInTransaction(repository, current, taskId, decision, itemKey));
                    result = { taskId: item.taskId, ok: true, result: vote };
                }
                catch (error)
                {
                    if (!(error instanceof ApprovalTaskError)) throw error;
                    result = { taskId: item.taskId, ok: false, error: describeFailure(error) };
                }
                await repository.CompleteItem(current.account.id, key, [...saved, result]);
                return result;
            });
            results.push(outcome);
        }
        const succeeded = results.filter((item) => item.ok).length;
        return { results, succeeded, failed: results.length - succeeded };
    }
    public Timeline(actor: IActor, requestId: string, query: TimelineQuery)
    {
        return this.unit.Run(async (repository) => repository.Timeline(await repository.CurrentActor(actor), requestId, query));
    }
}
