import { useLanguagePreference } from "~/modules/preferences/languagePreference";
import { formatNotificationContent, notificationCopy } from "./notificationCopy";
import { Link } from "react-router";
import { ArrowUpRight, Check, CircleDot } from "lucide-react";
import type { Notification } from "@workflow/contracts";
import { ActionButton } from "~/components/actions/ActionButton";
import { cn } from "~/lib/utils";
import { formatInstant } from "~/modules/reviews/formatDue";
import { notificationDestination } from "~/services/notificationService";

export interface INotificationEntryProps
{
    notification: Notification;
    pending?: boolean;
    disabled?: boolean;
    compact?: boolean;
    onMarkRead(id: string): Promise<unknown> | void;
    onNavigate?(): void;
}

/** Renders a single notification item with Bangkok timestamp, accessible read indicator, and safe destination link. */
export function NotificationEntry({
    notification,
    pending = false,
    disabled = false,
    compact = false,
    onMarkRead,
    onNavigate,
}: INotificationEntryProps)
{
    const locale = useLanguagePreference();
    const t = (text: string) => notificationCopy(text, locale);
    const content = formatNotificationContent(notification, locale);
    const unread = notification.readAt === null;
    const destination = notificationDestination(notification);
    const busy = pending || disabled;

    function handleNavigate(): void
    {
        if (unread && !busy)
        {
            void onMarkRead(notification.id);
        }
        onNavigate?.();
    }

    return (
        <article
            className={cn(
                "flex flex-col gap-3 transition-colors motion-reduce:transition-none",
                compact ? "p-3" : "p-4 sm:p-5",
                unread ? "bg-accent/30" : "bg-card",
            )}
        >
            <div className="flex flex-wrap items-start justify-between gap-2">
                <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                        {unread ? (
                            <span className="inline-flex items-center gap-1 rounded-full bg-primary/10 px-2 py-0.5 text-xs font-medium text-foreground">
                                <CircleDot aria-hidden="true" className="size-3 text-primary" />
                                {t("Unread")}
                            </span>
                        ) : (
                            <span className="inline-flex items-center gap-1 rounded-full bg-muted px-2 py-0.5 text-xs text-muted-foreground">
                                <Check aria-hidden="true" className="size-3" />
                                {t("Read")}
                            </span>
                        )}
                        <time dateTime={notification.createdAt} className="text-xs text-muted-foreground">
                            {locale === "th" ? `${new Date(notification.createdAt).toLocaleString("th-TH", { timeZone: "Asia/Bangkok", dateStyle: "medium", timeStyle: "short" })} (กรุงเทพฯ)` : formatInstant(notification.createdAt)}
                        </time>
                    </div>
                    <h3 className={cn("wrap-anywhere text-sm leading-snug", unread ? "font-semibold" : "font-medium")}>
                        {content.title}
                    </h3>
                    <p className="wrap-anywhere text-sm text-muted-foreground">
                        {content.message}
                    </p>
                </div>
            </div>
            {(destination || unread) && (
                <div className="flex flex-wrap items-center gap-2">
                    {destination && (
                        <Link
                            to={destination.to}
                            onClick={handleNavigate}
                            className="inline-flex min-h-9 items-center gap-1.5 rounded-md border bg-background px-3 py-1.5 text-xs font-medium text-foreground transition-colors hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring motion-reduce:transition-none"
                        >
                            <span>{t(destination.label)}</span>
                            <ArrowUpRight aria-hidden="true" className="size-3.5" />
                        </Link>
                    )}
                    {unread && (
                        <ActionButton
                            type="button"
                            variant="outline"
                            size="small"
                            disabled={busy}
                            onClick={() => void onMarkRead(notification.id)}
                        >
                            {pending ? t("Marking…") : t("Mark read")}
                        </ActionButton>
                    )}
                </div>
            )}
        </article>
    );
}
