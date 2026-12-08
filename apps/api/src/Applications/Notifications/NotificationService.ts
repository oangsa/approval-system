import type { NotificationSearch } from "@workflow/contracts";
import { ApprovalTaskError } from "../../Domains/Approvals/ApprovalTaskRules";
import type { IActor } from "../../Domains/Identity/Identity";
import type { INotificationUnitOfWork } from "../../Domains/Notifications/Ports";

export class NotificationService
{
    constructor(private readonly unit: INotificationUnitOfWork, private readonly now: () => Date = () => new Date())
    {}
    public Search(actor: IActor, query: NotificationSearch)
    {
        return this.unit.Run(async (repository) =>
        {
            const current = await repository.CurrentActor(actor);
            return repository.Search(current.account.id, query);
        });
    }
    public MarkRead(actor: IActor, id: string)
    {
        return this.unit.Run(async (repository) =>
        {
            const current = await repository.CurrentActor(actor);
            const notification = await repository.MarkRead(current.account.id, id, this.now());
            if (!notification) throw new ApprovalTaskError("NOT_FOUND");
            return notification;
        });
    }
    public MarkAllRead(actor: IActor)
    {
        return this.unit.Run(async (repository) =>
        {
            const current = await repository.CurrentActor(actor);
            return repository.MarkAllRead(current.account.id, this.now());
        });
    }
}
