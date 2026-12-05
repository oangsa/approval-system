import { useLanguagePreference } from "~/modules/preferences/languagePreference";
import { notificationCopy } from "./notificationCopy";
import { useEffect, useRef, useState } from "react";
import { Link } from "react-router";
import { Bell, CheckCheck } from "lucide-react";
import { ActionButton } from "~/components/actions/ActionButton";
import { NotificationEntry } from "./NotificationEntry";
import { useOptionalNotifications } from "./NotificationProvider";

function bellAriaLabel(unreadCount: number, locale: "en" | "th"): string
{
    if (locale === "th")
    {
        return unreadCount > 0 ? `การแจ้งเตือน ยังไม่อ่าน ${unreadCount} รายการ` : "การแจ้งเตือน";
    }
    return unreadCount > 0 ? `Notifications, ${unreadCount} unread` : "Notifications";
}

/** Header notification bell with accessible unread count badge and quick-access popover. */
export function NotificationBell()
{
    const locale = useLanguagePreference();
    const t = (text: string) => notificationCopy(text, locale);
    const notifications = useOptionalNotifications();
    const [open, setOpen] = useState(false);
    const triggerRef = useRef<HTMLButtonElement>(null);
    const panelRef = useRef<HTMLDivElement>(null);

    const unreadCount = notifications?.unreadCount ?? 0;
    const previewItems = notifications?.previewItems ?? [];
    const loading = notifications?.loading ?? false;
    const error = notifications?.error ?? "";
    const pendingIds = notifications?.pendingIds ?? [];
    const markingAll = notifications?.markingAll ?? false;
    const badgeText = unreadCount > 99 ? "99+" : String(unreadCount);

    useEffect(() =>
    {
        if (!open)
        {
            return;
        }

        function onKeyDown(event: KeyboardEvent): void
        {
            if (event.key === "Escape")
            {
                setOpen(false);
                triggerRef.current?.focus();
            }
        }

        function onPointerDown(event: PointerEvent): void
        {
            if (
                !panelRef.current?.contains(event.target as Node)
                && !triggerRef.current?.contains(event.target as Node)
            )
            {
                setOpen(false);
            }
        }

        document.addEventListener("keydown", onKeyDown);
        document.addEventListener("pointerdown", onPointerDown);
        return () =>
        {
            document.removeEventListener("keydown", onKeyDown);
            document.removeEventListener("pointerdown", onPointerDown);
        };
    }, [open]);

    return (
        <div className="relative">
            <ActionButton
                ref={triggerRef}
                variant="ghost"
                size="icon"
                type="button"
                className="relative"
                aria-label={bellAriaLabel(unreadCount, locale)}
                aria-expanded={open}
                aria-controls="notifications-popover"
                onClick={() => setOpen((previous) => !previous)}
            >
                <Bell aria-hidden="true" className="size-4 shrink-0" />
                {unreadCount > 0 && (
                    <span
                        aria-hidden="true"
                        className="absolute -right-0.5 -top-0.5 inline-flex min-w-5 items-center justify-center rounded-full bg-primary px-1.5 py-0.5 text-[11px] font-semibold leading-none tabular-nums text-primary-foreground"
                    >
                        {badgeText}
                    </span>
                )}
            </ActionButton>
            {open && (
                <div
                    ref={panelRef}
                    id="notifications-popover"
                    role="region"
                    aria-label={t("Notifications")}
                    className="absolute right-0 top-full z-40 mt-2 w-80 max-w-[calc(100vw-2rem)] rounded-lg border bg-popover text-popover-foreground shadow-md sm:w-96"
                >
                    <div className="flex flex-wrap items-center justify-between gap-2 border-b px-4 py-3">
                        <div>
                            <p className="text-sm font-semibold">{t("Notifications")}</p>
                            <p className="text-xs text-muted-foreground">
                                {unreadCount > 0 ? locale === "th" ? `ยังไม่อ่าน ${unreadCount} รายการ` : `${unreadCount} unread` : t("All caught up")}
                            </p>
                        </div>
                        {notifications && (
                            <ActionButton
                                type="button"
                                variant="ghost"
                                size="small"
                                disabled={unreadCount === 0 || markingAll}
                                onClick={() => void notifications.markAllRead()}
                            >
                                <CheckCheck aria-hidden="true" className="size-3.5" />
                                <span>{markingAll ? t("Marking…") : t("Mark all as read")}</span>
                            </ActionButton>
                        )}
                    </div>
                    <div className="max-h-96 overflow-y-auto">
                        {error && (
                            <div role="alert" className="space-y-3 p-4">
                                <p className="text-sm text-destructive">{t(error)}</p>
                                {notifications && (
                                    <ActionButton
                                        type="button"
                                        variant="outline"
                                        size="small"
                                        onClick={() => void notifications.refresh()}
                                    >
                                        {t("Retry")}
                                    </ActionButton>
                                )}
                            </div>
                        )}
                        {loading && previewItems.length === 0 ? (
                            <p role="status" className="px-4 py-6 text-sm text-muted-foreground">
                                {t("Loading notifications…")}
                            </p>
                        ) : previewItems.length === 0 && !error ? (
                            <p role="status" className="px-4 py-6 text-sm text-muted-foreground">
                                {t("No unread notifications.")}
                            </p>
                        ) : previewItems.length > 0 ? (
                            <ul className="divide-y">
                                {previewItems.map((item) => (
                                    <li key={item.id}>
                                        <NotificationEntry
                                            compact
                                            notification={item}
                                            pending={pendingIds.includes(item.id)}
                                            disabled={markingAll}
                                            onMarkRead={(id) => notifications?.markRead(id)}
                                            onNavigate={() => setOpen(false)}
                                        />
                                    </li>
                                ))}
                            </ul>
                        ) : null}
                    </div>
                    <div className="border-t p-2">
                        <Link
                            to="/notifications"
                            onClick={() => setOpen(false)}
                            className="flex min-h-10 w-full items-center justify-center rounded-md px-3 py-2 text-sm font-medium text-foreground transition-colors hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring motion-reduce:transition-none"
                        >
                            {t("View all notifications")}
                        </Link>
                    </div>
                </div>
            )}
        </div>
    );
}
