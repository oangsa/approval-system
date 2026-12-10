import { UrlParameterNotice } from "~/components/navigation/UrlParameterNotice";
import { useRecoverableSearchParams } from "~/components/navigation/useRecoverableSearchParams";
import { useI18n } from "~/lib/i18n";
import { useEffect } from "react";
import { useSession } from "~/modules/auth/sessionContext";
import { CheckCheck, RefreshCw } from "lucide-react";
import { notificationSearchSchema } from "@workflow/contracts";
import { ActionButton } from "~/components/actions/ActionButton";
import { CollectionPagination } from "~/components/collections/CollectionPagination";
import { PageHeader } from "~/components/layout/PageHeader";
import { cn } from "~/lib/utils";
import { NotificationList } from "./NotificationList";
import { useNotifications, type NotificationInboxFilter } from "./NotificationProvider";

const INBOX_PAGE_SIZE = 20;

const inboxQueryGroups = ["page", "filter"] as const;

function parseInboxUrl(params: URLSearchParams)
{
    const filter = params.get("filter") ?? "all";
    const page = notificationSearchSchema.shape.pageNumber.safeParse(Number(params.get("page") ?? 1));
    return (filter === "all" || filter === "unread") && page.success
        ? { filter, pageNumber: page.data }
        : null;
}

export interface INotificationsPageProps
{
    navigationPending: boolean;
}

/** Full notification inbox page consuming the shared NotificationProvider state. */
export function NotificationsPage({ navigationPending }: INotificationsPageProps)
{
    const { t } = useI18n();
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

    const { generation, user } = useSession();
    const { setParams, query, recovered, dismiss } = useRecoverableSearchParams(parseInboxUrl, inboxQueryGroups, `${generation}:${user?.id ?? ""}`, !navigationPending);
    const filter: NotificationInboxFilter = query?.filter === "unread" ? "unread" : "all";
    const pageNumber = query?.pageNumber ?? 1;

    useEffect(() =>
    {
        if (query && !navigationPending) loadInbox({ filter, pageNumber, pageSize: INBOX_PAGE_SIZE });
    }, [filter, pageNumber, query, navigationPending, loadInbox]);

    useEffect(() =>
    {
        return () =>
        {
            deactivateInbox();
        };
    }, [deactivateInbox]);

    useEffect(() =>
    {
        if (navigationPending || !query) return;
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
    }, [navigationPending, query, inboxLoading, inboxRefreshing, inboxPagination, inboxQuery, filter, pageNumber, setParams]);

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
                title={t("notification.Notifications")}
                description={t("notification.description")}
                actions={
                    <>
                        <ActionButton
                            type="button"
                            variant="outline"
                            disabled={inboxLoading || inboxRefreshing}
                            onClick={handleRefresh}
                        >
                            <RefreshCw aria-hidden="true" className="size-4" />
                            <span>{t("notification.refresh")}</span>
                        </ActionButton>
                        <ActionButton
                            type="button"
                            variant="primary"
                            disabled={unreadCount === 0 || markingAll}
                            onClick={() => void markAllRead()}
                        >
                            <CheckCheck aria-hidden="true" className="size-4" />
                            <span>{markingAll ? t("notification.marking") : t("notification.markAllRead")}</span>
                        </ActionButton>
                    </>
                }
            />

            <UrlParameterNotice visible={recovered} dismiss={dismiss} />
            <div className="flex flex-wrap items-center justify-between gap-3">
                <div role="tablist" aria-label={t("notification.filter")} className="inline-flex rounded-lg border bg-card p-1">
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
                        {t("notification.all")}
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
                        <span>{t("notification.unread")}</span>
                        <span className="tabular-nums text-xs opacity-90">({unreadCount})</span>
                    </button>
                </div>
            </div>

            <NotificationList
                items={inboxItems}
                loading={inboxLoading}
                refreshing={inboxRefreshing}
                error={inboxError}
                emptyMessage={filter === "unread" ? t("notification.emptyUnread") : t("notification.empty")}
                pendingIds={pendingIds}
                markingAll={markingAll}
                onRetry={retryInbox}
                onMarkRead={markRead}
            />

            {!inboxLoading && inboxPagination && (
                <CollectionPagination pagination={inboxPagination} itemCount={inboxItems.length} refreshing={inboxRefreshing} onPageChange={changePage} />
            )}
        </div>
    );
}
