import { CircleAlert, CircleCheck, TriangleAlert, X } from "lucide-react";
import type { ReactNode } from "react";
import { ActionButton } from "~/components/actions/ActionButton";
import { useI18n } from "~/lib/i18n";

const variants = {
    warning: { icon: TriangleAlert, classes: "border-status-warning/30 bg-status-warning/10 text-status-warning" },
    success: { icon: CircleCheck, classes: "border-status-success/30 bg-status-success/10 text-status-success" },
    error: { icon: CircleAlert, classes: "border-status-danger/30 bg-status-danger/10 text-status-danger" },
};

interface IFeedbackNoticeProps
{
    tone: keyof typeof variants;
    role?: "alert" | "status";
    children: ReactNode;
    onDismiss?(): void;
}

export function FeedbackNotice({ tone, role = tone === "error" ? "alert" : "status", children, onDismiss }: IFeedbackNoticeProps)
{
    const { t } = useI18n();
    const { icon: Icon, classes } = variants[tone];

    return <div role={role} className={`flex items-start gap-3 rounded-lg border px-4 py-3 text-sm ${classes}`}>
        <Icon aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
        <div className="min-w-0 flex-1 space-y-2 wrap-anywhere">{children}</div>
        {onDismiss && <ActionButton type="button" variant="ghost" size="icon" className="-my-2 shrink-0 text-current" aria-label={t("root.dismissNotice")} onClick={onDismiss}>
            <X aria-hidden="true" className="size-4" />
        </ActionButton>}
    </div>;
}
