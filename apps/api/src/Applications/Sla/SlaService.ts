import { slaProcessRequestSchema, type SlaProcessResult } from "@workflow/contracts";
import type { ISlaUnitOfWork } from "../../Domains/Sla/Ports";
import {
    buildEscalationEventKey,
    buildEscalationNotification,
    buildOverdueReminderNotification,
    buildReminderEventKey,
    isSlaEligible,
} from "../../Domains/Sla/SlaRules";

export class SlaService
{
    constructor(
        private readonly unit: ISlaUnitOfWork,
        private readonly now: () => Date = () => new Date(),
    )
    {
    }

    public async ProcessDue(batchSize?: number): Promise<SlaProcessResult>
    {
        const { batchSize: limit } = slaProcessRequestSchema.parse(
            batchSize === undefined ? {} : { batchSize },
        );
        const runAt = this.now();
        const candidates = await this.unit.SelectOverdueCandidates(runAt, limit);
        let processedCount = 0;
        let reminderCount = 0;
        let escalationCount = 0;

        for (const candidate of candidates)
        {
            const outcome = await this.unit.Run(async (repository) =>
            {
                const locked = await repository.LockSlot(candidate.slotId, runAt);
                if (!locked || !isSlaEligible({
                    requestStatus: locked.requestStatus,
                    cycleIsActive: locked.cycleIsActive,
                    currentCycleId: locked.currentCycleId,
                    cycleId: locked.cycleId,
                    stageStatus: locked.stageStatus,
                    slotStatus: locked.slotStatus,
                    dueAt: locked.dueAt,
                    now: runAt,
                }))
                {
                    return { eligible: false, reminders: 0, escalations: 0 };
                }

                const dueAt = locked.dueAt!;
                const reminderRecipients = new Set<string>();
                if (locked.eligibleReviewerId)
                {
                    reminderRecipients.add(locked.eligibleReviewerId);
                    for (const delegateId of locked.eligibleDelegateIds)
                    {
                        reminderRecipients.add(delegateId);
                    }
                }

                let reminders = 0;
                for (const recipientId of reminderRecipients)
                {
                    const logicalEventKey = buildReminderEventKey(
                        locked.slotId,
                        dueAt,
                        locked.slotVersion,
                        recipientId,
                    );
                    const notification = buildOverdueReminderNotification({
                        requestId: locked.requestId,
                        slotId: locked.slotId,
                        requestNumber: locked.requestNumber,
                        stageNumber: locked.stageNumber,
                    });
                    const claimed = await repository.ClaimAndRecordNotification({
                        logicalEventKey,
                        eventType: "TASK_OVERDUE_REMINDER",
                        taskId: locked.slotId,
                        requestId: locked.requestId,
                        cycleId: locked.cycleId,
                        recipientId,
                        dueAt,
                        now: runAt,
                        notification,
                    });
                    if (claimed)
                    {
                        reminders++;
                    }
                }

                const adminRecipients = new Set<string>(locked.activeAdminIds);
                let escalations = 0;
                for (const adminId of adminRecipients)
                {
                    const logicalEventKey = buildEscalationEventKey(locked.slotId, dueAt, adminId);
                    const notification = buildEscalationNotification({
                        slotId: locked.slotId,
                        requestNumber: locked.requestNumber,
                        stageNumber: locked.stageNumber,
                    });
                    const claimed = await repository.ClaimAndRecordNotification({
                        logicalEventKey,
                        eventType: "TASK_ESCALATED",
                        taskId: locked.slotId,
                        requestId: locked.requestId,
                        cycleId: locked.cycleId,
                        recipientId: adminId,
                        dueAt,
                        now: runAt,
                        notification,
                    });
                    if (claimed)
                    {
                        escalations++;
                    }
                }

                return { eligible: true, reminders, escalations };
            });

            if (outcome.eligible)
            {
                processedCount++;
            }
            reminderCount += outcome.reminders;
            escalationCount += outcome.escalations;
        }

        return { processedCount, reminderCount, escalationCount };
    }
}
