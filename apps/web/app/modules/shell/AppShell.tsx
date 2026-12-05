import { useEffect, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { NavLink, useLocation, useNavigate } from "react-router";
import { Bell, UserRoundCheck, ListChecks, BarChart3, ClipboardCheck, Files, ChevronDown, UserRound, LayoutDashboard, LogOut, Menu, PanelLeftClose, PanelLeftOpen, Settings, SlidersHorizontal, X } from "lucide-react";
import { ActionButton } from "~/components/actions/ActionButton";
import { ProductIdentity } from "~/components/layout/ProductIdentity";
import { LanguageControl } from "~/components/preferences/LanguageControl";
import { ThemeControl } from "~/components/preferences/ThemeControl";
import { useI18n } from "~/lib/i18n";
import { useSession } from "~/modules/auth/sessionContext";
import { navigationItems, visibleNavigation, type INavigationItem } from "~/modules/shell/navigation";
import { NotificationBell } from "~/modules/notifications/NotificationBell";
import { cn } from "~/lib/utils";

const itemIcons: Record<string, typeof LayoutDashboard> = {
    "/delegations": UserRoundCheck,
    "/notifications": Bell,
    "/admin/escalations": ListChecks,
    "/requests": Files,
    "/reviews": ClipboardCheck,
    "/dashboard": LayoutDashboard,
    "/reports": BarChart3,
    "/settings": Settings,
    "/admin/request-types": SlidersHorizontal,
};
interface IAppShellProps
{
    children: ReactNode;
}
export function AppShell({ children }: IAppShellProps)
{
    const { user, signOut } = useSession();
    const { t } = useI18n();
    const navigate = useNavigate();
    const { pathname } = useLocation();
    const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
    const [drawerOpen, setDrawerOpen] = useState(false);
    const [accountOpen, setAccountOpen] = useState(false);
    const drawerTrigger = useRef<HTMLButtonElement>(null);
    const drawerPanel = useRef<HTMLDialogElement>(null);
    const accountTrigger = useRef<HTMLButtonElement>(null);
    const accountPanel = useRef<HTMLDivElement>(null);
    const items = user ? visibleNavigation(navigationItems, user.roles) : [];
    const workspaceItems = items.filter((item) => item.to !== "/settings" && item.section !== "administration");
    const adminItems = items.filter((item) => item.section === "administration");
    const settingsItems = items.filter((item) => item.to === "/settings");

    const matchedItem = items.find((item) => pathname === item.to || pathname.startsWith(`${item.to}/`));
    const pageTitle = pathname === "/requests/new"
        ? t("nav.newRequest")
        : pathname === "/admin/request-types/new"
            ? t("nav.newRequestType")
            : matchedItem
                ? t(matchedItem.labelKey)
                : t("nav.workspace");

    useEffect(() =>
    {
        document.title = `${pageTitle} · ${t("home.title")}`;
    }, [pageTitle, t]);

    useEffect(() =>
    {
        if (!drawerOpen) return;
        const panel = drawerPanel.current;
        panel?.showModal();
        panel?.querySelector<HTMLElement>("a")?.focus();
        function onResize()
        {
            if (window.innerWidth >= 768) setDrawerOpen(false);
        }
        window.addEventListener("resize", onResize);
        return () =>
        {
            window.removeEventListener("resize", onResize);
            panel?.close();
            drawerTrigger.current?.focus();
        };
    }, [drawerOpen]);
    useEffect(() =>
    {
        if (!accountOpen) return;
        function onKeyDown(event: globalThis.KeyboardEvent)
        {
            if (event.key === "Escape")
            {
                setAccountOpen(false);
                accountTrigger.current?.focus();
            }
        }
        function onPointerDown(event: PointerEvent)
        {
            if (!accountPanel.current?.contains(event.target as Node) && !accountTrigger.current?.contains(event.target as Node))
            {
                setAccountOpen(false);
                accountTrigger.current?.focus();
            }
        }
        document.addEventListener("keydown", onKeyDown);
        document.addEventListener("pointerdown", onPointerDown);
        return () =>
        {
            document.removeEventListener("keydown", onKeyDown);
            document.removeEventListener("pointerdown", onPointerDown);
        };
    }, [accountOpen]);
    function trapTab(event: KeyboardEvent<HTMLDialogElement>)
    {
        if (event.key !== "Tab") return;
        const controls = Array.from(event.currentTarget.querySelectorAll<HTMLElement>("a[href], button:not([disabled])"));
        const first = controls[0];
        const last = controls[controls.length - 1];
        if (event.shiftKey && document.activeElement === first)
        {
            event.preventDefault();
            last?.focus();
        }
        else if (!event.shiftKey && document.activeElement === last)
        {
            event.preventDefault();
            first?.focus();
        }
    }
    async function handleSignOut(): Promise<void>
    {
        setAccountOpen(false);
        await signOut();
        navigate("/auth/login", { replace: true });
    }
    function renderLink(item: INavigationItem, desktop = false)
    {
        const Icon = itemIcons[item.to] ?? LayoutDashboard;
        return (
            <NavLink to={item.to} onClick={() => setDrawerOpen(false)}
                className={({ isActive }) => cn("flex min-h-11 items-center gap-3 rounded-md px-3 py-2.5 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring motion-reduce:transition-none", isActive ? "bg-primary text-primary-foreground shadow-sm" : "text-muted-foreground hover:bg-secondary hover:text-secondary-foreground")}>
                <Icon aria-hidden="true" className="size-4 shrink-0" />
                <span className={desktop ? sidebarCollapsed ? "sr-only" : "sr-only lg:not-sr-only" : "min-w-0 break-words"}>{t(item.labelKey)}</span>
            </NavLink>
        );
    }
    return (
        <div className="flex min-h-svh bg-muted/20">
            <a href="#main-content" className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:rounded-md focus:bg-primary focus:px-4 focus:py-3 focus:text-primary-foreground">{t("nav.skipToContent")}</a>
            <nav id="desktop-navigation" aria-label={t("nav.primaryAria")} className={cn("sticky top-0 hidden h-svh w-20 shrink-0 flex-col border-r bg-background md:flex transition-[width] motion-reduce:transition-none", sidebarCollapsed ? "lg:w-20" : "lg:w-64")}>
                <div className="flex h-16 shrink-0 items-center justify-center border-b px-3"><LayoutDashboard aria-hidden="true" className={cn("size-5 shrink-0", !sidebarCollapsed && "lg:hidden")} /><span className={sidebarCollapsed ? "sr-only" : "sr-only lg:not-sr-only"}><ProductIdentity /></span></div>
                <div className="min-h-0 flex-1 space-y-6 overflow-y-auto px-3 py-6">
                    <div>
                        <p className={cn("mb-3 px-3 text-xs font-medium text-muted-foreground", sidebarCollapsed ? "sr-only" : "sr-only lg:not-sr-only")}>{t("nav.workspace")}</p>
                        <ul className="space-y-1.5">{workspaceItems.map((item) => <li key={item.to}>{renderLink(item, true)}</li>)}</ul>
                    </div>
                    {adminItems.length > 0 && <div>
                        <p className={cn("mb-3 px-3 text-xs font-medium text-muted-foreground", sidebarCollapsed ? "sr-only" : "sr-only lg:not-sr-only")}>{t("nav.administration")}</p>
                        <ul className="space-y-1.5">{adminItems.map((item) => <li key={item.to}>{renderLink(item, true)}</li>)}</ul>
                    </div>}
                </div>
                <div className="space-y-1.5 border-t p-3">
                    {settingsItems.map((item) => <div key={item.to}>{renderLink(item, true)}</div>)}
                </div>
                <div className="flex items-center gap-3 border-t px-5 py-4">
                    <span className="flex size-8 shrink-0 items-center justify-center rounded-md border bg-muted/60 text-muted-foreground"><UserRound aria-hidden="true" className="size-4" /></span>
                    <div className={cn("min-w-0", sidebarCollapsed ? "sr-only" : "sr-only lg:not-sr-only")}><p className="truncate text-sm font-medium">{user?.displayName}</p><p className="mt-0.5 text-xs leading-relaxed text-muted-foreground">{user?.roles.map((role) => t(`roles.${role}`)).join(" · ")}</p></div>
                </div>
            </nav>
            <div className="flex min-w-0 flex-1 flex-col">
                <header className="sticky top-0 z-30 flex h-16 shrink-0 items-center gap-3 border-b bg-background px-4 sm:px-6 lg:px-8">
                    <ActionButton variant="ghost" size="icon" type="button" className="hidden lg:inline-flex" aria-label={t(sidebarCollapsed ? "nav.expand" : "nav.collapse")} aria-expanded={!sidebarCollapsed} aria-controls="desktop-navigation" onClick={() => setSidebarCollapsed((collapsed) => !collapsed)}>{sidebarCollapsed ? <PanelLeftOpen aria-hidden="true" className="size-5" /> : <PanelLeftClose aria-hidden="true" className="size-5" />}</ActionButton>
                    <ActionButton ref={drawerTrigger} variant="ghost" size="icon" type="button" className="-ml-2 md:hidden" aria-label={t("nav.openMenu")} aria-expanded={drawerOpen} aria-controls="app-drawer" onClick={() => setDrawerOpen(true)}><Menu aria-hidden="true" className="size-5" /></ActionButton>
                    <div className="min-w-0"><p className="text-xs text-muted-foreground">{pathname.startsWith("/admin/") ? t("nav.administration") : t("nav.workspace")}</p><p className="truncate text-sm font-medium">{pageTitle}</p></div>
                    <div className="ml-auto flex min-w-0 items-center gap-2">
                        <LanguageControl variant="compact" className="hidden sm:inline-flex" />
                        <ThemeControl variant="compact" className="hidden sm:inline-flex" />
                        <NotificationBell />
                        <div className="relative min-w-0">
                            <ActionButton ref={accountTrigger} variant="ghost" type="button" aria-label={user?.displayName ?? t("shell.account")} className="max-w-36 gap-2 px-2 sm:max-w-64 sm:px-3" aria-expanded={accountOpen} aria-controls="account-details" onClick={() => setAccountOpen((open) => !open)}><UserRound aria-hidden="true" className="size-4 shrink-0" /><span className="truncate">{user?.displayName ?? t("shell.account")}</span><ChevronDown aria-hidden="true" className="hidden size-3.5 shrink-0 sm:block" /></ActionButton>
                            {accountOpen && user && <div ref={accountPanel} id="account-details" role="region" aria-label={t("shell.accountDetails")} className="absolute right-0 top-full mt-2 w-64 max-w-[calc(100vw-2rem)] rounded-lg border bg-popover p-2 text-popover-foreground shadow-md">
                                <div className="border-b px-3 py-2"><p className="truncate text-sm font-medium">{user.displayName}</p><p className="mt-1 truncate text-xs text-muted-foreground">{user.email}</p><p className="mt-1 text-xs text-muted-foreground">{user.roles.map((role) => t(`roles.${role}`)).join(", ")}</p></div>
                                <div className="flex flex-wrap items-center gap-2 border-b px-3 py-2 sm:hidden">
                                    <LanguageControl variant="compact" />
                                    <ThemeControl variant="compact" />
                                </div>
                                <ActionButton variant="danger" type="button" className="mt-1 w-full justify-start px-3" onClick={() => void handleSignOut()}><LogOut aria-hidden="true" className="size-4" />{t("shell.signOut")}</ActionButton>
                            </div>}
                        </div>
                    </div>
                </header>
                {drawerOpen && <dialog ref={drawerPanel} id="app-drawer" aria-modal="true" aria-label={t("nav.navigationMenu")} onCancel={(event) =>
                {
                    event.preventDefault();
                    setDrawerOpen(false);
                }} onKeyDown={trapTab} onClick={(event) =>
                {
                    if (event.target === event.currentTarget) setDrawerOpen(false);
                }} className="fixed inset-y-0 left-0 right-auto m-0 h-dvh max-h-none w-72 max-w-[calc(100vw-2rem)] overflow-y-auto overscroll-contain border-r bg-background p-4 text-foreground shadow-lg backdrop:bg-foreground/40 motion-safe:animate-in motion-safe:slide-in-from-left-4 motion-safe:duration-150 md:hidden">
                    <div className="mb-6 flex items-center justify-between gap-3 border-b pb-4"><ProductIdentity /><ActionButton variant="ghost" size="icon" type="button" aria-label={t("nav.closeMenu")} onClick={() => setDrawerOpen(false)}><X aria-hidden="true" className="size-5" /></ActionButton></div>
                    <p className="mb-3 px-3 text-xs font-medium text-muted-foreground">{t("nav.menu")}</p>
                    <ul className="space-y-1.5">{[...workspaceItems, ...adminItems, ...settingsItems].map((item) => <li key={item.to}>{renderLink(item)}</li>)}</ul>
                </dialog>}
                <main id="main-content" tabIndex={-1} className="min-w-0 flex-1 px-4 py-6 focus-visible:outline-2 focus-visible:outline-ring sm:px-6 lg:px-8 lg:py-8">{children}</main>
            </div>
        </div>
    );
}
