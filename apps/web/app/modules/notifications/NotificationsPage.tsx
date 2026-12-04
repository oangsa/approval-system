import { useLanguagePreference } from "~/modules/preferences/languagePreference";
import { notificationCopy } from "./notificationCopy";
import { useEffect } from "react";
import { useSearchParams } from "react-router";
import { CheckCheck, ChevronLeft, ChevronRight, RefreshCw } from "lucide-react";
import { ActionButton } from "~/components/actions/ActionButton";
import { PageHeader } from "~/components/layout/PageHeader";
import { cn } from "~/lib/utils";
import { NotificationList } from "./NotificationList";
import { useNotifications, type NotificationInboxFilter } from "./NotificationProvider";

const INBOX_PAGE_SIZE = 20;

function parsePageNumber(value: string | null): number
{
    const parsed = Number.parseInt(value ?? "1", 10);
    return Number.isFinite(parsed) && parsed >= 1 && parsed <= 10000 ? parsed : 1;
}

function parseFilter(value: string | null): NotificationInboxFilter
{
    return value === "unread" ? "unread" : "all";
}

export interface INotificationsPageProps
{
    navigationPending: boolean;
}

/** Full notification inbox page consuming the shared NotificationProvider state. */
export function NotificationsPage({ navigationPending }: INotificationsPageProps)
{
    const locale = useLanguagePreference();
    const t = (text: string) => notificationCopy(text, locale);
    const {
        unreadCount,
        pendingIds,
        markingAll,
        inboxItems,
        inboxPagination,
        inboxQuery,
        inboxLoading,
        inboxRefreshing,
        inboxError,
        refresh,
        loadInbox,
        deactivateInbox,
        retryInbox,
        markRead,
        markAllRead,
    } = useNotifications();

    const [params, setParams] = useSearchParams();
    const filter = parseFilter(params.get("filter"));
    const pageNumber = parsePageNumber(params.get("page"));

    useEffect(() =>
    {
        loadInbox({ filter, pageNumber, pageSize: INBOX_PAGE_SIZE });
    }, [filter, pageNumber, loadInbox]);

    useEffect(() =>
    {
        return () =>
        {
            deactivateInbox();
        };
    }, [deactivateInbox]);

    useEffect(() =>
    {
        if (navigationPending) return;
        if (!inboxLoading && !inboxRefreshing && inboxPagination && inboxQuery?.pageNumber === pageNumber && inboxQuery.filter === filter && pageNumber > Math.max(1, inboxPagination.totalPages))
        {
            setParams((previous) =>
            {
                const next = new URLSearchParams(previous);
                const lastPage = Math.max(1, inboxPagination.totalPages);
                if (lastPage === 1) next.delete("page");
                else next.set("page", String(lastPage));
                return next;
            }, { replace: true });
        }
    }, [navigationPending, inboxLoading, inboxRefreshing, inboxPagination, inboxQuery, filter, pageNumber, setParams]);

    function changeFilter(nextFilter: NotificationInboxFilter): void
    {
        setParams((previous) =>
        {
            const next = new URLSearchParams(previous);
            if (nextFilter === "unread")
            {
                next.set("filter", "unread");
            }
            else
            {
                next.delete("filter");
            }
            next.delete("page");
            return next;
        });
    }

    function changePage(nextPage: number): void
    {
        setParams((previous) =>
        {
            const next = new URLSearchParams(previous);
            if (nextPage <= 1)
            {
                next.delete("page");
            }
            else
            {
                next.set("page", String(nextPage));
            }
            return next;
        });
    }

    function handleRefresh(): void
    {
        void refresh();
        retryInbox();
    }

    return (
        <div className="mx-auto max-w-5xl space-y-6">
            <PageHeader
                title={t("Notifications")}
                description={t("Review assignment updates, request outcomes, and escalation alerts.")}
                actions={
                    <>
                        <ActionButton
                            type="button"
                            variant="outline"
                            disabled={inboxLoading || inboxRefreshing}
                            onClick={handleRefresh}
                        >
                            <RefreshCw aria-hidden="true" className="size-4" />
                            <span>{t("Refresh")}</span>
                        </ActionButton>
                        <ActionButton
                            type="button"
                            variant="primary"
                            disabled={unreadCount === 0 || markingAll}
                            onClick={() => void markAllRead()}
                        >
                            <CheckCheck aria-hidden="true" className="size-4" />
                            <span>{markingAll ? t("Marking…") : t("Mark all as read")}</span>
                        </ActionButton>
                    </>
                }
            />

            <div className="flex flex-wrap items-center justify-between gap-3">
                <div role="tablist" aria-label={t("Notification filter")} className="inline-flex rounded-lg border bg-card p-1">
                    <button
                        type="button"
                        role="tab"
                        aria-selected={filter === "all"}
                        onClick={() => changeFilter("all")}
                        className={cn(
                            "min-h-10 rounded-md px-3 py-1.5 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring motion-reduce:transition-none",
                            filter === "all"
                                ? "bg-primary text-primary-foreground shadow-sm"
                                : "text-muted-foreground hover:bg-secondary hover:text-secondary-foreground",
                        )}
                    >
                        {t("All")}
                    </button>
                    <button
                        type="button"
                        role="tab"
                        aria-selected={filter === "unread"}
                        onClick={() => changeFilter("unread")}
                        className={cn(
                            "inline-flex min-h-10 items-center gap-2 rounded-md px-3 py-1.5 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring motion-reduce:transition-none",
                            filter === "unread"
                                ? "bg-primary text-primary-foreground shadow-sm"
                                : "text-muted-foreground hover:bg-secondary hover:text-secondary-foreground",
                        )}
                    >
                        <span>{t("Unread")}</span>
                        <span className="tabular-nums text-xs opacity-90">({unreadCount})</span>
                    </button>
                </div>
            </div>

            <NotificationList
                items={inboxItems}
                loading={inboxLoading}
                refreshing={inboxRefreshing}
                error={inboxError}
                emptyMessage={filter === "unread" ? t("You have no unread notifications.") : t("You have no notifications yet.")}
                pendingIds={pendingIds}
                markingAll={markingAll}
                onRetry={retryInbox}
                onMarkRead={markRead}
            />

            {!inboxLoading && inboxPagination && (
                <nav aria-label={t("Notifications pagination")} className="flex flex-wrap items-center justify-between gap-3 text-sm">
                    <div className="space-y-1">
                        <p aria-live="polite" className="tabular-nums text-muted-foreground">
                            {inboxPagination.totalCount} {t("results")}
                            {inboxPagination.totalPages > 0
                                ? ` · ${t("Page")} ${inboxPagination.currentPage} ${t("of")} ${inboxPagination.totalPages}`
                                : ""}
                        </p>
                        {inboxItems.length > 0 && (
                            <p className="text-xs tabular-nums text-muted-foreground">
                                {t("Showing")} {(inboxPagination.currentPage - 1) * inboxPagination.pageSize + 1}–
                                {(inboxPagination.currentPage - 1) * inboxPagination.pageSize + inboxItems.length}
                            </p>
                        )}
                    </div>
                    <div className="flex gap-2">
                        <ActionButton
                            type="button"
                            variant="outline"
                            disabled={inboxRefreshing || !inboxPagination.hasPrevious}
                            onClick={() => changePage(inboxPagination.currentPage - 1)}
                        >
                            <ChevronLeft aria-hidden="true" className="size-4" />
                            <span>{t("Previous")}</span>
                        </ActionButton>
                        <ActionButton
                            type="button"
                            variant="outline"
                            disabled={inboxRefreshing || !inboxPagination.hasNext}
                            onClick={() => changePage(inboxPagination.currentPage + 1)}
                        >
                            <span>{t("Next")}</span>
                            <ChevronRight aria-hidden="true" className="size-4" />
                        </ActionButton>
                    </div>
                </nav>
            )}
        </div>
    );
}
