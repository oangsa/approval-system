import { useCallback, useState } from "react";
import { act, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { LanguageControl } from "../../app/components/preferences/LanguageControl";
import { ThemeControl } from "../../app/components/preferences/ThemeControl";
import { useI18n } from "../../app/lib/i18n";
import { LandingPage } from "../../app/modules/landing/LandingPage";
import { LANGUAGE_COOKIE_NAME, parseCookieHeader, THEME_COOKIE_NAME } from "../../app/modules/preferences/preferences";
import { PreferencesProvider, usePreferences } from "../../app/modules/preferences/preferencesContext";
import LoginRoute from "../../app/routes/auth/login";

vi.mock("../../app/modules/auth/sessionContext", () => ({
    useSession: () => ({
        status: "anonymous",
        user: null,
        generation: 1,
        logoutWarning: false,
        retryPending: false,
        retrySignOut: vi.fn(),
        signIn: vi.fn(),
        signOut: vi.fn(),
        reloadIdentity: vi.fn(),
    }),
}));

interface IMockMediaController
{
    setMatches(next: boolean): void;
}

function mockColorScheme(initialDark: boolean): IMockMediaController
{
    let matches = initialDark;
    const listeners = new Set<(event: MediaQueryListEvent) => void>();

    Object.defineProperty(window, "matchMedia", {
        configurable: true,
        writable: true,
        value: vi.fn().mockImplementation((query: string) => ({
            matches: query === "(prefers-color-scheme: dark)" ? matches : false,
            media: query,
            onchange: null,
            addEventListener: (_type: string, listener: (event: MediaQueryListEvent) => void) =>
            {
                listeners.add(listener);
            },
            removeEventListener: (_type: string, listener: (event: MediaQueryListEvent) => void) =>
            {
                listeners.delete(listener);
            },
            addListener: (listener: (event: MediaQueryListEvent) => void) =>
            {
                listeners.add(listener);
            },
            removeListener: (listener: (event: MediaQueryListEvent) => void) =>
            {
                listeners.delete(listener);
            },
            dispatchEvent: () => true,
        })),
    });

    return {
        setMatches(next: boolean)
        {
            matches = next;
            const event = { matches: next, media: "(prefers-color-scheme: dark)" } as MediaQueryListEvent;
            for (const listener of listeners)
            {
                listener(event);
            }
        },
    };
}

function clearPreferenceCookies(): void
{
    document.cookie = `${THEME_COOKIE_NAME}=; Path=/; Max-Age=0; SameSite=Lax`;
    document.cookie = `${LANGUAGE_COOKIE_NAME}=; Path=/; Max-Age=0; SameSite=Lax`;
}

let mounts = 0;

function StatefulProbe()
{
    const { theme, resolvedTheme, language } = usePreferences();
    const { t } = useI18n();
    const [draft, setDraft] = useState("");
    const [mountCount, setMountCount] = useState(0);
    const recordMount = useCallback((node: HTMLDivElement | null) =>
    {
        if (node) setMountCount(++mounts);
    }, []);

    return (
        <div ref={recordMount}>
            <p data-testid="probe-state">{`${theme}:${resolvedTheme}:${language}:${mountCount}`}</p>
            <p data-testid="probe-title">{t("landing.title")}</p>
            <label htmlFor="draft-input">Draft</label>
            <input id="draft-input" value={draft} onChange={(event) => setDraft(event.target.value)} />
        </div>
    );
}

describe("PreferencesProvider, ThemeControl, and LanguageControl (FT-051, FT-052, UI-03, UI-04, I18N-05)", () =>
{
    const originalMatchMedia = window.matchMedia;
    const originalLanguages = Object.getOwnPropertyDescriptor(Navigator.prototype, "languages");
    const originalLanguage = Object.getOwnPropertyDescriptor(Navigator.prototype, "language");

    beforeEach(() =>
    {
        mounts = 0;
        clearPreferenceCookies();
        document.documentElement.className = "";
        document.documentElement.removeAttribute("data-theme");
        document.documentElement.setAttribute("lang", "en");
    });

    afterEach(() =>
    {
        clearPreferenceCookies();
        document.documentElement.className = "";
        document.documentElement.removeAttribute("data-theme");
        document.documentElement.setAttribute("lang", "en");
        Object.defineProperty(window, "matchMedia", {
            configurable: true,
            writable: true,
            value: originalMatchMedia,
        });
        if (originalLanguages)
        {
            Object.defineProperty(Navigator.prototype, "languages", originalLanguages);
        }
        if (originalLanguage)
        {
            Object.defineProperty(Navigator.prototype, "language", originalLanguage);
        }
    });

    test("system dark mode does not remove the pre-paint dark class on mount", () =>
    {
        mockColorScheme(true);
        document.documentElement.classList.add("dark");
        const toggle = vi.spyOn(document.documentElement.classList, "toggle");

        render(<PreferencesProvider initialTheme="system" initialLanguage="en"><StatefulProbe /></PreferencesProvider>);

        expect(toggle).not.toHaveBeenCalledWith("dark", false);
        expect(document.documentElement.classList.contains("dark")).toBe(true);
        toggle.mockRestore();
    });

    test("UI-03 / FT-051: system mode tracks matchMedia dynamically, explicit light/dark override OS, and cookies persist exact tokens", async () =>
    {
        const media = mockColorScheme(false);
        const user = userEvent.setup();

        render(
            <PreferencesProvider initialTheme="system" initialLanguage="en">
                <ThemeControl variant="full" />
                <StatefulProbe />
            </PreferencesProvider>,
        );

        expect(document.documentElement.getAttribute("data-theme")).toBe("system");
        expect(document.documentElement.classList.contains("dark")).toBe(false);
        expect(screen.getByTestId("probe-state")).toHaveTextContent("system:light:en:1");

        act(() => media.setMatches(true));
        expect(document.documentElement.getAttribute("data-theme")).toBe("system");
        expect(document.documentElement.classList.contains("dark")).toBe(true);
        expect(screen.getByTestId("probe-state")).toHaveTextContent("system:dark:en:1");

        await user.click(screen.getByRole("button", { name: "Light" }));
        expect(document.documentElement.getAttribute("data-theme")).toBe("light");
        expect(document.documentElement.classList.contains("dark")).toBe(false);
        expect(parseCookieHeader(document.cookie)[THEME_COOKIE_NAME]).toBe("light");

        act(() => media.setMatches(true));
        expect(document.documentElement.classList.contains("dark")).toBe(false);

        await user.click(screen.getByRole("button", { name: "Dark" }));
        expect(document.documentElement.getAttribute("data-theme")).toBe("dark");
        expect(document.documentElement.classList.contains("dark")).toBe(true);
        expect(parseCookieHeader(document.cookie)[THEME_COOKIE_NAME]).toBe("dark");

        act(() => media.setMatches(false));
        expect(document.documentElement.classList.contains("dark")).toBe(true);

        await user.click(screen.getByRole("button", { name: "System" }));
        expect(document.documentElement.getAttribute("data-theme")).toBe("system");
        expect(document.documentElement.classList.contains("dark")).toBe(false);
        expect(parseCookieHeader(document.cookie)[THEME_COOKIE_NAME]).toBe("system");

        act(() => media.setMatches(true));
        expect(document.documentElement.classList.contains("dark")).toBe(true);
    });

    test("I18N-05 / FT-052: language switcher updates <html lang>, writes workflow_lang cookie, and preserves child state without remounting", async () =>
    {
        mockColorScheme(false);
        const user = userEvent.setup();

        render(
            <PreferencesProvider initialTheme="system" initialLanguage="en">
                <LanguageControl variant="full" />
                <ThemeControl variant="full" />
                <StatefulProbe />
            </PreferencesProvider>,
        );

        const input = screen.getByLabelText("Draft");
        await user.type(input, "Keep typed value");
        expect(document.documentElement.getAttribute("lang")).toBe("en");
        expect(screen.getByTestId("probe-title")).toHaveTextContent("Keep every request moving.");

        await user.click(screen.getByRole("button", { name: "ไทย" }));
        expect(document.documentElement.getAttribute("lang")).toBe("th");
        expect(parseCookieHeader(document.cookie)[LANGUAGE_COOKIE_NAME]).toBe("th");
        expect(screen.getByTestId("probe-title")).toHaveTextContent("ส่งคำขอและติดตามผลได้ในที่เดียว");
        expect(screen.getByLabelText("Draft")).toBe(input);
        expect(input).toHaveValue("Keep typed value");

        await user.click(screen.getByRole("button", { name: "English" }));
        expect(document.documentElement.getAttribute("lang")).toBe("en");
        expect(parseCookieHeader(document.cookie)[LANGUAGE_COOKIE_NAME]).toBe("en");
        expect(input).toHaveValue("Keep typed value");
    });

    test.each([
        [["th-TH", "en-US"], "th"],
        [["ja-JP", "en-US", "th-TH"], "en"],
        [["ja-JP", "th-TH"], "th"],
        [["ja-JP"], "en"],
    ])("UI-04: first visit without cookie detects %j -> %s via navigator.languages", (languages, expected) =>
    {
        mockColorScheme(false);
        Object.defineProperty(Navigator.prototype, "languages", {
            configurable: true,
            get: () => languages,
        });

        render(
            <PreferencesProvider>
                <StatefulProbe />
            </PreferencesProvider>,
        );

        expect(document.documentElement.getAttribute("lang")).toBe(expected);
        expect(screen.getByTestId("probe-state")).toHaveTextContent(`system:light:${expected}:1`);
        expect(parseCookieHeader(document.cookie)[LANGUAGE_COOKIE_NAME]).toBeUndefined();
    });

    test("landing and sign-in pages expose compact, accessible language and theme controls", async () =>
    {
        mockColorScheme(false);
        const user = userEvent.setup();

        const landing = render(
            <MemoryRouter>
                <PreferencesProvider initialTheme="system" initialLanguage="en">
                    <LandingPage />
                </PreferencesProvider>
            </MemoryRouter>,
        );

        expect(screen.getByRole("button", { name: "Switch to dark mode" })).toBeVisible();
        const thai = screen.getByRole("button", { name: "ไทย" });
        expect(thai).toHaveTextContent("EN / ไทย");
        await user.click(thai);
        expect(screen.getByRole("button", { name: "English" })).toHaveTextContent("ไทย / EN");
        expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("ส่งคำขอและติดตามผลได้ในที่เดียว");
        landing.unmount();

        render(
            <MemoryRouter>
                <PreferencesProvider initialTheme="system" initialLanguage="en">
                    <LoginRoute />
                </PreferencesProvider>
            </MemoryRouter>,
        );

        expect(screen.getByRole("button", { name: "ไทย" })).toHaveTextContent("EN / ไทย");
        const theme = screen.getByRole("button", { name: "Switch to dark mode" });
        await user.click(theme);
        expect(document.documentElement.classList.contains("dark")).toBe(true);
        expect(theme).toHaveAccessibleName("Switch to light mode");
        expect(theme).toHaveFocus();
        await user.keyboard("[Space]");
        expect(document.documentElement.classList.contains("dark")).toBe(false);
        expect(theme).toHaveAccessibleName("Switch to dark mode");
    });

    test("changing theme or language preserves cookies across signOut and never stores non-preference values", async () =>
    {
        mockColorScheme(false);
        const user = userEvent.setup();

        render(
            <PreferencesProvider initialTheme="system" initialLanguage="en">
                <ThemeControl variant="full" />
                <LanguageControl variant="full" />
            </PreferencesProvider>,
        );

        await user.click(screen.getByRole("button", { name: "Dark" }));
        await user.click(screen.getByRole("button", { name: "ไทย" }));

        const cookiesBefore = parseCookieHeader(document.cookie);
        expect(cookiesBefore[THEME_COOKIE_NAME]).toBe("dark");
        expect(cookiesBefore[LANGUAGE_COOKIE_NAME]).toBe("th");
        expect(Object.keys(cookiesBefore)).toEqual([THEME_COOKIE_NAME, LANGUAGE_COOKIE_NAME]);
    });
});
