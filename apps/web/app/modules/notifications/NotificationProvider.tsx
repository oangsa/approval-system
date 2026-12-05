import { useI18n } from "~/lib/i18n";
import { formatMessageFailure, type IMessageFailure } from "~/lib/i18n/errors";
import {
    createContext,
    useCallback,
    useContext,
    useEffect,
    useMemo,
    useRef,
    useState,
    type ReactNode,
} from "react";
import type { z } from "zod";
import { paginationSchema, type MarkAllReadResult, type Notification } from "@workflow/contracts";
import { useSession } from "~/modules/auth/sessionContext";
import {
    markAllNotificationsRead,
    markNotificationRead,
    searchNotifications,
} from "~/services/notificationService";

export const DEFAULT_NOTIFICATION_POLL_INTERVAL_MS = 45_000;

export type NotificationInboxFilter = "all" | "unread";

export interface INotificationInboxQuery
{
    filter: NotificationInboxFilter;
    pageNumber: number;
    pageSize: number;
}

export interface INotificationContext
{
    unreadCount: number;
    previewItems: Notification[];
    loading: boolean;
    refreshing: boolean;
    error: string;
    pendingIds: readonly string[];
    markingAll: boolean;
    inboxItems: Notification[];
    inboxPagination: z.infer<typeof paginationSchema> | null;
    inboxLoading: boolean;
    inboxRefreshing: boolean;
    inboxError: string;
    inboxQuery: INotificationInboxQuery | null;
    refresh(): Promise<void>;
    loadInbox(query: INotificationInboxQuery): void;
    deactivateInbox(): void;
    retryInbox(): void;
    markRead(id: string): Promise<Notification | null>;
    markAllRead(): Promise<MarkAllReadResult | null>;
}

interface INotificationProviderState
{
    scope: string;
    unreadCount: number;
    previewItems: Notification[];
    loading: boolean;
    refreshing: boolean;
    hasLoaded: boolean;
    error: IMessageFailure | null;
    pendingIds: string[];
    markingAll: boolean;
    inboxItems: Notification[];
    inboxPagination: z.infer<typeof paginationSchema> | null;
    inboxLoading: boolean;
    inboxRefreshing: boolean;
    inboxError: IMessageFailure | null;
    inboxQuery: INotificationInboxQuery | null;
}

function createInitialState(scope: string): INotificationProviderState
{
    return {
        scope,
        unreadCount: 0,
        previewItems: [],
        loading: scope !== "",
        refreshing: false,
        hasLoaded: false,
        error: null,
        pendingIds: [],
        markingAll: false,
        inboxItems: [],
        inboxPagination: null,
        inboxLoading: false,
        inboxRefreshing: false,
        inboxError: null,
        inboxQuery: null,
    };
}

const NotificationContext = createContext<INotificationContext | null>(null);

export interface INotificationProviderProps
{
    children: ReactNode;
    pollIntervalMs?: number;
}

/** Provides shared, session-isolated notification unread counts, bell preview, and inbox state. */
export function NotificationProvider({
    children,
    pollIntervalMs = DEFAULT_NOTIFICATION_POLL_INTERVAL_MS,
}: INotificationProviderProps)
{
    const { status, user, generation } = useSession();
    const { locale } = useI18n();
    const scope = status === "authenticated" && user ? `${generation}:${user.id}` : "";

    const [state, setState] = useState<INotificationProviderState>(() => createInitialState(scope));

    const scopeRef = useRef(scope);
    const prevScopeRef = useRef(scope);
    const generationRef = useRef(generation);
    const mutationEpochRef = useRef(0);
    const inboxRequestIdRef = useRef(0);
    const pollControllerRef = useRef<AbortController | null>(null);
    const inboxControllerRef = useRef<AbortController | null>(null);
    const inboxQueryRef = useRef<INotificationInboxQuery | null>(null);
    const pendingMutationsRef = useRef(0);
    const mutationFailedRef = useRef(false);

    scopeRef.current = scope;
    generationRef.current = generation;

    const runPoll = useCallback(async (manual = false, preserveError = false): Promise<void> =>
    {
        const activeScope = scopeRef.current;
        const activeGeneration = generationRef.current;
        if (!activeScope || pendingMutationsRef.current > 0)
        {
            return;
        }

        pollControllerRef.current?.abort();
        const controller = new AbortController();
        pollControllerRef.current = controller;
        const capturedEpoch = mutationEpochRef.current;

        setState((previous) =>
        {
            const base = previous.scope === activeScope ? previous : createInitialState(activeScope);
            return {
                ...base,
                loading: !base.hasLoaded,
                refreshing: base.hasLoaded && manual,
                error: manual ? null : base.error,
            };
        });

        try
        {
            const result = await searchNotifications(
                {
                    pageNumber: 1,
                    pageSize: 5,
                    search: [{ name: "readAt", condition: "ISNULL" }],
                    orderBy: "createdAt desc",
                },
                { signal: controller.signal, generation: activeGeneration },
            );

            if (
                controller.signal.aborted
                || activeScope !== scopeRef.current
                || capturedEpoch !== mutationEpochRef.current
            )
            {
                return;
            }

            setState((previous) =>
            {
                const base = previous.scope === activeScope ? previous : createInitialState(activeScope);
                return {
                    ...base,
                    unreadCount: result.pagination.totalCount,
                    previewItems: result.items,
                    loading: false,
                    refreshing: false,
                    hasLoaded: true,
                    error: preserveError ? base.error : null,
                };
            });
        }
        catch (failure: unknown)
        {
            if (
                controller.signal.aborted
                || activeScope !== scopeRef.current
                || capturedEpoch !== mutationEpochRef.current
            )
            {
                return;
            }

            setState((previous) =>
            {
                const base = previous.scope === activeScope ? previous : createInitialState(activeScope);
                return {
                    ...base,
                    loading: false,
                    refreshing: false,
                    hasLoaded: true,
                    error: { key: "notification.loadFailed", cause: failure },
                };
            });
        }
    }, []);

    const runInboxSearch = useCallback(async (query: INotificationInboxQuery, isRetry = false, preserveError = false): Promise<void> =>
    {
        const activeScope = scopeRef.current;
        const activeGeneration = generationRef.current;
        if (!activeScope)
        {
            return;
        }

        inboxQueryRef.current = query;
        if (pendingMutationsRef.current > 0)
        {
            return;
        }
        inboxControllerRef.current?.abort();
        const controller = new AbortController();
        inboxControllerRef.current = controller;
        inboxRequestIdRef.current += 1;
        const requestId = inboxRequestIdRef.current;
        const capturedEpoch = mutationEpochRef.current;

        setState((previous) =>
        {
            const base = previous.scope === activeScope ? previous : createInitialState(activeScope);
            const hasExisting = base.inboxPagination !== null && isRetry;
            return {
                ...base,
                inboxQuery: query,
                inboxLoading: !hasExisting,
                inboxRefreshing: hasExisting,
                inboxError: preserveError ? base.inboxError : null,
            };
        });

        try
        {
            const result = await searchNotifications(
                {
                    pageNumber: query.pageNumber,
                    pageSize: query.pageSize,
                    search: query.filter === "unread" ? [{ name: "readAt", condition: "ISNULL" }] : [],
                    orderBy: "createdAt desc",
                },
                { signal: controller.signal, generation: activeGeneration },
            );

            if (
                controller.signal.aborted
                || activeScope !== scopeRef.current
                || requestId !== inboxRequestIdRef.current
                || capturedEpoch !== mutationEpochRef.current
            )
            {
                return;
            }

            setState((previous) =>
            {
                const base = previous.scope === activeScope ? previous : createInitialState(activeScope);
                const syncUnreadCount = query.filter === "unread"
                    ? result.pagination.totalCount
                    : base.unreadCount;

                return {
                    ...base,
                    unreadCount: syncUnreadCount,
                    inboxItems: result.items,
                    inboxPagination: result.pagination,
                    inboxLoading: false,
                    inboxRefreshing: false,
                    inboxError: preserveError ? base.inboxError : null,
                };
            });
        }
        catch (failure: unknown)
        {
            if (
                controller.signal.aborted
                || activeScope !== scopeRef.current
                || requestId !== inboxRequestIdRef.current
                || capturedEpoch !== mutationEpochRef.current
            )
            {
                return;
            }

            setState((previous) =>
            {
                const base = previous.scope === activeScope ? previous : createInitialState(activeScope);
                return {
                    ...base,
                    inboxLoading: false,
                    inboxRefreshing: false,
                    inboxError: { key: "notification.loadFailed", cause: failure },
                };
            });
        }
    }, []);

    const revalidate = useCallback(async (preserveError = false): Promise<void> =>
    {
        const requests = [runPoll(false, preserveError)];
        if (inboxQueryRef.current)
        {
            requests.push(runInboxSearch(inboxQueryRef.current, true, preserveError));
        }
        await Promise.all(requests);
    }, [runPoll, runInboxSearch]);

    const finishMutation = useCallback(async (activeScope: string): Promise<void> =>
    {
        if (activeScope !== scopeRef.current) return;
        mutationEpochRef.current += 1;
        pendingMutationsRef.current -= 1;
        if (pendingMutationsRef.current !== 0) return;

        const capturedEpoch = mutationEpochRef.current;
        let pollController: AbortController | null;
        let inboxController: AbortController | null;
        do
        {
            const reconciliation = revalidate(mutationFailedRef.current);
            pollController = pollControllerRef.current;
            inboxController = inboxControllerRef.current;
            await reconciliation;
        }
        while (
            activeScope === scopeRef.current
            && capturedEpoch === mutationEpochRef.current
            && (pollController !== pollControllerRef.current || inboxController !== inboxControllerRef.current)
        );
        if (activeScope === scopeRef.current && capturedEpoch === mutationEpochRef.current)
        {
            setState((previous) => previous.scope === activeScope ? { ...previous, markingAll: false } : previous);
        }
    }, [revalidate]);

    useEffect(() =>
    {
        return () =>
        {
            inboxControllerRef.current?.abort();
        };
    }, []);

    useEffect(() =>
    {
        if (prevScopeRef.current !== scope)
        {
            prevScopeRef.current = scope;
            mutationEpochRef.current += 1;
            inboxRequestIdRef.current += 1;
            pollControllerRef.current?.abort();
            inboxControllerRef.current?.abort();
            inboxQueryRef.current = null;
            pendingMutationsRef.current = 0;
            mutationFailedRef.current = false;
            setState(createInitialState(scope));
        }

        if (!scope)
        {
            pollControllerRef.current?.abort();
            inboxControllerRef.current?.abort();
            return;
        }

        let timer: number | null = null;

        function stopTimer(): void
        {
            if (timer !== null)
            {
                window.clearInterval(timer);
                timer = null;
            }
        }

        function startTimer(): void
        {
            stopTimer();
            timer = window.setInterval(() =>
            {
                if (document.visibilityState === "visible")
                {
                    void revalidate();
                }
            }, pollIntervalMs);
        }

        function handleVisibilityChange(): void
        {
            if (document.visibilityState === "hidden")
            {
                stopTimer();
                return;
            }

            if (document.visibilityState === "visible")
            {
                void revalidate();
                startTimer();
            }
        }

        if (document.visibilityState !== "hidden")
        {
            void runPoll(false);
            startTimer();
        }

        document.addEventListener("visibilitychange", handleVisibilityChange);

        return () =>
        {
            stopTimer();
            document.removeEventListener("visibilitychange", handleVisibilityChange);
            pollControllerRef.current?.abort();
        };
    }, [scope, pollIntervalMs, runPoll, revalidate]);

    const refresh = useCallback(async (): Promise<void> =>
    {
        await runPoll(true);
    }, [runPoll]);

    const loadInbox = useCallback((query: INotificationInboxQuery): void =>
    {
        void runInboxSearch(query, false);
    }, [runInboxSearch]);

    const deactivateInbox = useCallback((): void =>
    {
        inboxQueryRef.current = null;
        inboxControllerRef.current?.abort();
        inboxRequestIdRef.current += 1;
    }, []);

    const retryInbox = useCallback((): void =>
    {
        if (inboxQueryRef.current)
        {
            void runInboxSearch(inboxQueryRef.current, true);
        }
    }, [runInboxSearch]);

    const markRead = useCallback(async (id: string): Promise<Notification | null> =>
    {
        const activeScope = scopeRef.current;
        const activeGeneration = generationRef.current;
        if (!activeScope)
        {
            return null;
        }

        mutationEpochRef.current += 1;
        if (pendingMutationsRef.current === 0) mutationFailedRef.current = false;
        pendingMutationsRef.current += 1;
        pollControllerRef.current?.abort();
        inboxControllerRef.current?.abort();
        setState((previous) =>
        {
            const base = previous.scope === activeScope ? previous : createInitialState(activeScope);
            if (base.pendingIds.includes(id))
            {
                return base;
            }
            return {
                ...base,
                pendingIds: [...base.pendingIds, id],
            };
        });

        try
        {
            const updated = await markNotificationRead(id, { generation: activeGeneration });
            if (activeScope !== scopeRef.current)
            {
                return null;
            }

            setState((previous) =>
            {
                const base = previous.scope === activeScope ? previous : createInitialState(activeScope);
                const previewMatch = base.previewItems.find((item) => item.id === id);
                const inboxMatch = base.inboxItems.find((item) => item.id === id);
                const wasAlreadyRead = (previewMatch !== undefined && previewMatch.readAt !== null)
                    || (inboxMatch !== undefined && inboxMatch.readAt !== null);
                const nextUnreadCount = !wasAlreadyRead && updated.readAt !== null
                    ? Math.max(0, base.unreadCount - 1)
                    : base.unreadCount;

                return {
                    ...base,
                    unreadCount: nextUnreadCount,
                    pendingIds: base.pendingIds.filter((pendingId) => pendingId !== id),
                    error: null,
                    inboxError: null,
                    previewItems: base.previewItems.map((item) => (item.id === id ? updated : item)),
                    inboxItems: base.inboxItems.map((item) => (item.id === id ? updated : item)),
                };
            });

            return updated;
        }
        catch (failure: unknown)
        {
            if (activeScope !== scopeRef.current)
            {
                return null;
            }

            mutationFailedRef.current = true;
            const error: IMessageFailure = { key: "notification.updateFailed", cause: failure };
            setState((previous) =>
            {
                const base = previous.scope === activeScope ? previous : createInitialState(activeScope);
                return {
                    ...base,
                    pendingIds: base.pendingIds.filter((pendingId) => pendingId !== id),
                    error: base.error || error,
                    inboxError: base.inboxError || error,
                };
            });
            return null;
        }
        finally
        {
            await finishMutation(activeScope);
        }
    }, [finishMutation]);

    const markAllRead = useCallback(async (): Promise<MarkAllReadResult | null> =>
    {
        const activeScope = scopeRef.current;
        const activeGeneration = generationRef.current;
        if (!activeScope)
        {
            return null;
        }

        mutationEpochRef.current += 1;
        if (pendingMutationsRef.current === 0) mutationFailedRef.current = false;
        pendingMutationsRef.current += 1;
        pollControllerRef.current?.abort();
        inboxControllerRef.current?.abort();
        setState((previous) =>
        {
            const base = previous.scope === activeScope ? previous : createInitialState(activeScope);
            return {
                ...base,
                markingAll: true,
                error: null,
            };
        });

        try
        {
            const result = await markAllNotificationsRead({ generation: activeGeneration });
            if (activeScope !== scopeRef.current)
            {
                return null;
            }

            return result;
        }
        catch (failure: unknown)
        {
            if (activeScope !== scopeRef.current)
            {
                return null;
            }

            mutationFailedRef.current = true;
            const error: IMessageFailure = { key: "notification.markAllFailed", cause: failure };
            setState((previous) =>
            {
                const base = previous.scope === activeScope ? previous : createInitialState(activeScope);
                return {
                    ...base,
                    error,
                    inboxError: error,
                };
            });
            return null;
        }
        finally
        {
            await finishMutation(activeScope);
        }
    }, [finishMutation]);

    const current = state.scope === scope ? state : createInitialState(scope);

    const value = useMemo<INotificationContext>(
        () => ({
            unreadCount: current.unreadCount,
            previewItems: current.previewItems,
            loading: current.loading,
            refreshing: current.refreshing,
            error: formatMessageFailure(current.error, locale),
            pendingIds: current.pendingIds,
            markingAll: current.markingAll,
            inboxItems: current.inboxItems,
            inboxPagination: current.inboxPagination,
            inboxLoading: current.inboxLoading,
            inboxRefreshing: current.inboxRefreshing,
            inboxError: formatMessageFailure(current.inboxError, locale),
            inboxQuery: current.inboxQuery,
            refresh,
            loadInbox,
            deactivateInbox,
            retryInbox,
            markRead,
            markAllRead,
        }),
        [current, locale, refresh, loadInbox, deactivateInbox, retryInbox, markRead, markAllRead],
    );

    return (
        <NotificationContext.Provider value={value}>
            {children}
        </NotificationContext.Provider>
    );
}

/** Optional notification context hook for header components that may render standalone in tests. */
export function useOptionalNotifications(): INotificationContext | null
{
    return useContext(NotificationContext);
}

/** Requires an active NotificationProvider ancestor. */
export function useNotifications(): INotificationContext
{
    const context = useContext(NotificationContext);
    if (!context)
    {
        throw new Error("useNotifications must be used inside NotificationProvider");
    }
    return context;
}
