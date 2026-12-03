import { useLanguagePreference } from "~/modules/preferences/languagePreference";
import { notificationCopy } from "./notificationCopy";
import { Inbox } from "lucide-react";
import type { Notification } from "@workflow/contracts";
import { ActionButton } from "~/components/actions/ActionButton";
import { NotificationEntry } from "./NotificationEntry";

export interface INotificationListProps
{
    items: Notification[];
    loading: boolean;
    refreshing?: boolean;
    error: string;
    emptyMessage: string;
    pendingIds: readonly string[];
    markingAll?: boolean;
    onRetry?(): void;
    onMarkRead(id: string): Promise<unknown> | void;
}

/** Displays notification entries with distinct loading, error, and empty states. */
export function NotificationList({
    items,
    loading,
    refreshing = false,
    error,
    emptyMessage,
    pendingIds,
    markingAll = false,
    onRetry,
    onMarkRead,
}: INotificationListProps)
{
    const locale = useLanguagePreference();
    const t = (text: string) => notificationCopy(text, locale);
    if (error && items.length === 0)
    {
        return (
            <div role="alert" className="space-y-3 rounded-lg border bg-card p-6">
                <p className="text-sm text-destructive">{t(error)}</p>
                {onRetry && (
                    <ActionButton type="button" variant="outline" onClick={onRetry}>
                        {t("Retry")}
                    </ActionButton>
                )}
            </div>
        );
    }

    if (loading)
    {
        return (
            <div aria-busy="true" className="space-y-3">
                <p role="status" className="text-sm text-muted-foreground">
                    {t("Loading notifications…")}
                </p>
                <div aria-hidden="true" className="space-y-3 motion-safe:animate-pulse">
                    {[1, 2, 3].map((row) => (
                        <div key={row} className="h-24 rounded-lg border bg-muted" />
                    ))}
                </div>
            </div>
        );
    }

    if (items.length === 0)
    {
        return (
            <div className="flex flex-col items-center gap-3 rounded-lg border border-dashed bg-card px-4 py-12 text-center">
                <Inbox aria-hidden="true" className="size-8 text-muted-foreground" />
                <p role="status" className="text-sm text-muted-foreground">
                    {emptyMessage}
                </p>
            </div>
        );
    }

    return (
        <div className="space-y-3" aria-busy={refreshing}>
            {error && (
                <div role="alert" className="flex flex-wrap items-center justify-between gap-3 rounded-lg border bg-card p-4">
                    <p className="text-sm text-destructive">{t(error)}</p>
                    {onRetry && (
                        <ActionButton type="button" variant="outline" size="small" onClick={onRetry}>
                            {t("Retry")}
                        </ActionButton>
                    )}
                </div>
            )}
            {refreshing && (
                <p role="status" className="text-sm text-muted-foreground">
                    {t("Refreshing notifications…")}
                </p>
            )}
            <ul className="divide-y overflow-hidden rounded-lg border bg-card">
                {items.map((item) => (
                    <li key={item.id}>
                        <NotificationEntry
                            notification={item}
                            pending={pendingIds.includes(item.id)}
                            disabled={markingAll}
                            onMarkRead={onMarkRead}
                        />
                    </li>
                ))}
            </ul>
        </div>
    );
}
