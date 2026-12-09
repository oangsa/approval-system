import type { ReactNode } from "react";
import { isRouteErrorResponse, Links, Meta, Outlet, Scripts, ScrollRestoration, useRouteError, useRouteLoaderData, type LoaderFunctionArgs } from "react-router";
import { useI18n } from "~/lib/i18n";
import { SessionProvider } from "~/modules/auth/sessionContext";
import { DEFAULT_PREFERENCES, resolveSsrPreferenceResolution } from "~/modules/preferences/preferences";
import { PreferencesProvider, usePreferences } from "~/modules/preferences/preferencesContext";
import "@fontsource-variable/inter";
import "@fontsource-variable/noto-sans-thai";
import "./app.css";

interface ILayoutProps
{
    children: ReactNode;
}

const THEME_INIT_SCRIPT = "(()=>{try{var r=document.documentElement;var t=r.getAttribute('data-theme');if(t==='dark'||(t==='system'&&typeof window.matchMedia==='function'&&window.matchMedia('(prefers-color-scheme: dark)').matches)){r.classList.add('dark');}else{r.classList.remove('dark');}}catch{}})();";

export async function loader({ request }: LoaderFunctionArgs)
{
    return resolveSsrPreferenceResolution(request);
}

export function shouldRevalidate(): boolean
{
    return false;
}

function DocumentShell({ children }: ILayoutProps)
{
    const { theme, language, resolvedTheme } = usePreferences();
    return (
        <html lang={language} data-theme={theme} className={resolvedTheme === "dark" ? "dark" : undefined} suppressHydrationWarning>
            <head>
                <meta charSet="utf-8" />
                <meta name="viewport" content="width=device-width, initial-scale=1" />
                <Meta />
                <Links />
                <script dangerouslySetInnerHTML={{ __html: THEME_INIT_SCRIPT }} />
            </head>
            <body>
                {children}
                <ScrollRestoration />
                <Scripts />
            </body>
        </html>
    );
}

export function Layout({ children }: ILayoutProps)
{
    const data = useRouteLoaderData<typeof loader>("root");
    const initial = data?.preferences ?? DEFAULT_PREFERENCES;

    return (
        <PreferencesProvider
            initialTheme={initial.theme}
            initialLanguage={initial.language}
            detectClientLanguage={data?.detectClientLanguage ?? false}
        >
            <DocumentShell>{children}</DocumentShell>
        </PreferencesProvider>
    );
}

export default function App()
{
    return (
        <SessionProvider>
            <Outlet />
        </SessionProvider>
    );
}

export function ErrorBoundary()
{
    const error = useRouteError();
    const { t } = useI18n();
    const message = isRouteErrorResponse(error) && error.status === 404
        ? t("root.notFound")
        : t("root.errorGeneric");
    return <main className="mx-auto max-w-xl p-8"><h1 className="text-2xl font-semibold">{message}</h1></main>;
}
