import { useEffect, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { NavLink, useLocation, useNavigate } from "react-router";
import { Bell, UserRoundCheck, ListChecks, BarChart3, ClipboardCheck, Files, ChevronDown, UserRound, LayoutDashboard, LogOut, Menu, Settings, SlidersHorizontal, X } from "lucide-react";
import type { UserRole } from "@workflow/contracts";
import { ActionButton } from "~/components/actions/ActionButton";
import { ProductIdentity } from "~/components/layout/ProductIdentity";
import { useSession } from "~/modules/auth/sessionContext";
import { setLanguagePreference, useLanguagePreference } from "~/modules/preferences/languagePreference";
import { NotificationBell } from "~/modules/notifications/NotificationBell";
import { navigationItems, visibleNavigation } from "~/modules/shell/navigation";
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
function roleLabel(roles: readonly UserRole[]): string
{
    return roles.join(", ");
}
interface IAppShellProps
{
    children: ReactNode;
}
export function AppShell({ children }: IAppShellProps)
{
    const locale = useLanguagePreference();
    const { user, signOut } = useSession();
    const navigate = useNavigate();
    const { pathname } = useLocation();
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

    const pageTitle = pathname === "/requests/new"
        ? "New request"
        : pathname === "/admin/request-types/new"
            ? "New request type"
            : items.find((item) => pathname === item.to || pathname.startsWith(`${item.to}/`))?.label ?? "Workspace";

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
    function renderLink(item: { to: string; label: string })
    {
        const Icon = itemIcons[item.to] ?? LayoutDashboard;
        return (
            <NavLink to={item.to} onClick={() => setDrawerOpen(false)}
                className={({ isActive }) => cn("flex min-h-11 items-center gap-3 rounded-md px-3 py-2.5 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring motion-reduce:transition-none", isActive ? "bg-primary text-primary-foreground shadow-sm" : "text-muted-foreground hover:bg-secondary hover:text-secondary-foreground")}>
                <Icon aria-hidden="true" className="size-4 shrink-0" />
                <span>{item.label}</span>
            </NavLink>
        );
    }
    return (
        <div className="flex min-h-svh bg-muted/20">
            <a href="#main-content" className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:rounded-md focus:bg-primary focus:px-4 focus:py-3 focus:text-primary-foreground">Skip to content</a>
            <nav id="desktop-navigation" aria-label="Primary" className="sticky top-0 hidden h-svh w-52 shrink-0 flex-col border-r bg-background md:flex lg:w-64">
                <div className="flex h-16 shrink-0 items-center border-b px-5"><ProductIdentity /></div>
                <div className="min-h-0 flex-1 space-y-6 overflow-y-auto px-3 py-6">
                    <div>
                        <p className="mb-3 px-3 text-xs font-medium text-muted-foreground">Workspace</p>
                        <ul className="space-y-1.5">{workspaceItems.map((item) => <li key={item.to}>{renderLink(item)}</li>)}</ul>
                    </div>
                    {adminItems.length > 0 && <div>
                        <p className="mb-3 px-3 text-xs font-medium text-muted-foreground">Administration</p>
                        <ul className="space-y-1.5">{adminItems.map((item) => <li key={item.to}>{renderLink(item)}</li>)}</ul>
                    </div>}
                </div>
                <div className="space-y-1.5 border-t p-3">
                    {settingsItems.map((item) => <div key={item.to}>{renderLink(item)}</div>)}
                </div>
                <div className="flex items-center gap-3 border-t px-5 py-4">
                    <span className="flex size-8 shrink-0 items-center justify-center rounded-md border bg-muted/60 text-muted-foreground"><UserRound aria-hidden="true" className="size-4" /></span>
                    <div className="min-w-0"><p className="truncate text-sm font-medium">{user?.displayName}</p><p className="mt-0.5 text-xs leading-relaxed text-muted-foreground">{user?.roles.map((role) => role === "REQUESTER" ? "Requester" : role === "REVIEWER" ? "Reviewer" : "Administrator").join(" · ")}</p></div>
                </div>
            </nav>
            <div className="flex min-w-0 flex-1 flex-col">
                <header className="sticky top-0 z-30 flex h-16 shrink-0 items-center gap-3 border-b bg-background px-4 sm:px-6 lg:px-8">
                    <ActionButton ref={drawerTrigger} variant="ghost" size="icon" type="button" className="-ml-2 md:hidden" aria-label="Open navigation menu" aria-expanded={drawerOpen} aria-controls="app-drawer" onClick={() => setDrawerOpen(true)}><Menu aria-hidden="true" className="size-5" /></ActionButton>
                    <div className="sr-only sm:not-sr-only sm:min-w-0"><p className="text-xs text-muted-foreground">{pathname.startsWith("/admin/") ? "Administration" : "Workspace"}</p><p className="truncate text-sm font-medium">{pageTitle}</p></div>
                    <div className="ml-auto flex min-w-0 items-center gap-2">
                        <select aria-label={locale === "th" ? "ภาษา" : "Language"} value={locale} onChange={(event) => setLanguagePreference(event.target.value as "en" | "th")} className="min-h-11 shrink-0 rounded-md border bg-background px-2 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
                            <option value="en">English</option>
                            <option value="th">ไทย</option>
                        </select>
                        <NotificationBell />
                        <div className="relative min-w-0">
                            <ActionButton ref={accountTrigger} variant="ghost" type="button" aria-label={user?.displayName ?? "Account"} className="size-11 max-w-36 gap-2 px-2 sm:w-auto sm:max-w-64 sm:px-3" aria-expanded={accountOpen} aria-controls="account-details" onClick={() => setAccountOpen((open) => !open)}><UserRound aria-hidden="true" className="size-4 shrink-0" /><span className="hidden truncate sm:inline">{user?.displayName ?? "Account"}</span><ChevronDown aria-hidden="true" className="hidden size-3.5 shrink-0 sm:block" /></ActionButton>
                            {accountOpen && user && <div ref={accountPanel} id="account-details" role="region" aria-label="Account details" className="absolute right-0 top-full mt-2 w-64 max-w-[calc(100vw-2rem)] rounded-lg border bg-popover p-2 text-popover-foreground shadow-md">
                                <div className="border-b px-3 py-2"><p className="truncate text-sm font-medium">{user.displayName}</p><p className="mt-1 truncate text-xs text-muted-foreground">{user.email}</p><p className="mt-1 text-xs text-muted-foreground">{roleLabel(user.roles)}</p></div>
                                <ActionButton variant="danger" type="button" className="mt-1 w-full justify-start px-3" onClick={() => void handleSignOut()}><LogOut aria-hidden="true" className="size-4" />Sign out</ActionButton>
                            </div>}
                        </div>
                    </div>
                </header>
                {drawerOpen && <dialog ref={drawerPanel} id="app-drawer" aria-modal="true" aria-label="Navigation menu" onCancel={(event) =>
                {
                    event.preventDefault();
                    setDrawerOpen(false);
                }} onKeyDown={trapTab} onClick={(event) =>
                {
                    if (event.target === event.currentTarget) setDrawerOpen(false);
                }} className="fixed inset-y-0 left-0 right-auto m-0 h-dvh max-h-none w-72 max-w-[calc(100vw-2rem)] overflow-y-auto overscroll-contain border-r bg-background p-4 text-foreground shadow-lg backdrop:bg-foreground/40 motion-safe:animate-in motion-safe:slide-in-from-left-4 motion-safe:duration-150 md:hidden">
                    <div className="mb-6 flex items-center justify-between gap-3 border-b pb-4"><ProductIdentity /><ActionButton variant="ghost" size="icon" type="button" aria-label="Close navigation menu" onClick={() => setDrawerOpen(false)}><X aria-hidden="true" className="size-5" /></ActionButton></div>
                    <p className="mb-3 px-3 text-xs font-medium text-muted-foreground">Menu</p>
                    <ul className="space-y-1.5">{[...workspaceItems, ...adminItems, ...settingsItems].map((item) => <li key={item.to}>{renderLink(item)}</li>)}</ul>
                </dialog>}
                <main id="main-content" tabIndex={-1} className="min-w-0 flex-1 px-4 py-6 focus-visible:outline-2 focus-visible:outline-ring sm:px-6 lg:px-8 lg:py-8">{children}</main>
            </div>
        </div>
    );
}
