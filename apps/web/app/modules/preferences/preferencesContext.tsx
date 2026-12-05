import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import {
    DEFAULT_LANGUAGE,
    DEFAULT_THEME,
    LANGUAGE_COOKIE_NAME,
    parseCookieHeader,
    parseLanguageList,
    parseLanguagePreference,
    parseOptionalLanguagePreference,
    parseThemePreference,
    serializePreferenceCookie,
    THEME_COOKIE_NAME,
    type LanguagePreference,
    type ResolvedTheme,
    type ThemePreference,
} from "./preferences";

export interface IPreferencesContext
{
    theme: ThemePreference;
    language: LanguagePreference;
    resolvedTheme: ResolvedTheme;
    setTheme(theme: ThemePreference): void;
    setLanguage(language: LanguagePreference): void;
}

const defaultContext: IPreferencesContext = {
    theme: DEFAULT_THEME,
    language: DEFAULT_LANGUAGE,
    resolvedTheme: "light",
    setTheme: () => undefined,
    setLanguage: () => undefined,
};

const PreferencesContext = createContext<IPreferencesContext>(defaultContext);

export interface IPreferencesProviderProps
{
    children: ReactNode;
    initialTheme?: ThemePreference;
    initialLanguage?: LanguagePreference;
    detectClientLanguage?: boolean;
}

function readNavigatorLanguages(): readonly string[]
{
    if (typeof navigator === "undefined")
    {
        return [];
    }
    if (Array.isArray(navigator.languages) && navigator.languages.length > 0)
    {
        return navigator.languages;
    }
    return navigator.language ? [navigator.language] : [];
}

function readSystemDark(): boolean
{
    if (typeof window === "undefined" || typeof window.matchMedia !== "function")
    {
        return false;
    }
    return window.matchMedia("(prefers-color-scheme: dark)").matches;
}

function applyDocumentTheme(theme: ThemePreference, resolvedTheme: ResolvedTheme): void
{
    if (typeof document === "undefined")
    {
        return;
    }
    const root = document.documentElement;
    root.setAttribute("data-theme", theme);
    root.classList.toggle("dark", resolvedTheme === "dark");
}

function applyDocumentLanguage(language: LanguagePreference): void
{
    if (typeof document === "undefined")
    {
        return;
    }
    document.documentElement.setAttribute("lang", language);
}

function writeCookie(name: string, value: string): void
{
    if (typeof document === "undefined")
    {
        return;
    }
    document.cookie = serializePreferenceCookie(name, value, window.location.protocol === "https:");
}

export function PreferencesProvider({
    children,
    initialTheme = DEFAULT_THEME,
    initialLanguage,
    detectClientLanguage,
}: IPreferencesProviderProps)
{
    const shouldDetectClientLanguage = detectClientLanguage ?? initialLanguage === undefined;
    const [theme, setThemeState] = useState<ThemePreference>(() => parseThemePreference(initialTheme));
    const [language, setLanguageState] = useState<LanguagePreference>(() => parseLanguagePreference(initialLanguage ?? DEFAULT_LANGUAGE));
    const [systemDark, setSystemDark] = useState<boolean>(false);

    useEffect(() =>
    {
        if (!shouldDetectClientLanguage || typeof document === "undefined")
        {
            return;
        }
        const cookies = parseCookieHeader(document.cookie);
        const saved = parseOptionalLanguagePreference(cookies[LANGUAGE_COOKIE_NAME]);
        if (saved !== null)
        {
            setLanguageState(saved);
            return;
        }
        setLanguageState(parseLanguageList(readNavigatorLanguages()));
    }, [shouldDetectClientLanguage]);

    useEffect(() =>
    {
        if (typeof window === "undefined" || typeof window.matchMedia !== "function")
        {
            return;
        }
        const media = window.matchMedia("(prefers-color-scheme: dark)");
        setSystemDark(media.matches);
        function handleChange(event: MediaQueryListEvent)
        {
            setSystemDark(event.matches);
        }
        if (typeof media.addEventListener === "function")
        {
            media.addEventListener("change", handleChange);
            return () => media.removeEventListener("change", handleChange);
        }
        if (typeof media.addListener === "function")
        {
            media.addListener(handleChange);
            return () => media.removeListener(handleChange);
        }
        return undefined;
    }, []);

    const resolvedTheme: ResolvedTheme = theme === "dark" ? "dark" : theme === "light" ? "light" : systemDark ? "dark" : "light";

    useEffect(() =>
    {
        applyDocumentTheme(theme, theme === "system" ? (readSystemDark() ? "dark" : "light") : resolvedTheme);
    }, [theme, resolvedTheme]);

    useEffect(() =>
    {
        applyDocumentLanguage(language);
    }, [language]);

    const setTheme = useCallback((nextTheme: ThemePreference) =>
    {
        const parsed = parseThemePreference(nextTheme);
        setThemeState(parsed);
        writeCookie(THEME_COOKIE_NAME, parsed);
        const nextResolved: ResolvedTheme = parsed === "dark" ? "dark" : parsed === "light" ? "light" : readSystemDark() ? "dark" : "light";
        applyDocumentTheme(parsed, nextResolved);
    }, []);

    const setLanguage = useCallback((nextLanguage: LanguagePreference) =>
    {
        const parsed = parseLanguagePreference(nextLanguage);
        setLanguageState(parsed);
        writeCookie(LANGUAGE_COOKIE_NAME, parsed);
        applyDocumentLanguage(parsed);
    }, []);

    const value = useMemo<IPreferencesContext>(() => ({
        theme,
        language,
        resolvedTheme,
        setTheme,
        setLanguage,
    }), [theme, language, resolvedTheme, setTheme, setLanguage]);

    return (
        <PreferencesContext.Provider value={value}>
            {children}
        </PreferencesContext.Provider>
    );
}

export function usePreferences(): IPreferencesContext
{
    return useContext(PreferencesContext);
}
