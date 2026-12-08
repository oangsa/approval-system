import { Navigate, Outlet, useLocation } from "react-router";
import { useI18n } from "~/lib/i18n";
import { useSession } from "~/modules/auth/sessionContext";
import { NotificationProvider } from "~/modules/notifications/NotificationProvider";
import { AppShell } from "~/modules/shell/AppShell";

/** Client-side guard: authenticated actors get the shell, anonymous visitors return to login with a return path. */
export function ProtectedLayout()
{
    const { status, generation } = useSession();
    const { t } = useI18n();
    const location = useLocation();

    if (status === "loading" || status === "idle")
    {
        return (
            <main className="flex min-h-screen items-center justify-center" aria-busy="true">
                <p className="text-sm text-muted-foreground">{t("shell.loading")}</p>
            </main>
        );
    }

    if (status === "anonymous")
    {
        const from = `${location.pathname}${location.search}`;
        return <Navigate to={`/auth/login?from=${encodeURIComponent(from)}`} replace />;
    }

    return (
        <NotificationProvider key={generation}>
            <AppShell>
                <Outlet />
            </AppShell>
        </NotificationProvider>
    );
}