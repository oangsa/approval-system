import type { Ref } from "react";
import { Ban, CheckCircle2, CircleDashed, Clock, RotateCcw, XCircle, CircleDot, AlertTriangle } from "lucide-react";
import { useI18n } from "~/lib/i18n";

const statusIcons = {
    DRAFT: CircleDashed,
    PENDING: Clock,
    RETURNED: RotateCcw,
    APPROVED: CheckCircle2,
    REJECTED: XCircle,
    WITHDRAWN: Ban,
    WAITING: Clock,
    ACTIONABLE: CircleDot,
    CANCELLED: Ban,
} as const;

const statusTones: Record<keyof typeof statusIcons, string> = {
    DRAFT: "bg-status-neutral/10 text-status-neutral",
    PENDING: "bg-status-warning/10 text-status-warning",
    RETURNED: "bg-status-info/10 text-status-info",
    APPROVED: "bg-status-success/10 text-status-success",
    REJECTED: "bg-status-danger/10 text-status-danger",
    WITHDRAWN: "bg-muted text-muted-foreground",
    WAITING: "bg-muted text-muted-foreground",
    ACTIONABLE: "bg-status-warning/10 text-status-warning",
    CANCELLED: "bg-muted text-muted-foreground",
};

export interface IStatusBadgeProps
{
    status: keyof typeof statusIcons;
    ref?: Ref<HTMLSpanElement>;
    tabIndex?: number;
}

export function StatusBadge({ status, ref, tabIndex }: IStatusBadgeProps)
{
    const { t } = useI18n();
    const Icon = statusIcons[status];
    return <span ref={ref} tabIndex={tabIndex} className={`focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring wrap-anywhere inline-flex max-w-full items-center gap-1.5 rounded-md border border-current/20 px-2 py-0.5 text-xs font-medium ${statusTones[status]}`}>
        <Icon aria-hidden="true" className="size-3.5 shrink-0" />
        {t(`status.${status}`)}
    </span>;
}

export function OverdueBadge()
{
    const { t } = useI18n();
    return <span className="inline-flex items-center gap-1 text-xs font-medium text-status-danger"><AlertTriangle aria-hidden="true" className="size-3.5 shrink-0" />{t("status.overdue")}</span>;
}
