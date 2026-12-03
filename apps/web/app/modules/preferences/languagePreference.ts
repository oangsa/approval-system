import { useSyncExternalStore } from "react";

export type Locale = "en" | "th";
const storageKey = "languagePreference";
const listeners = new Set<() => void>();
let fallbackPreference: Locale | null = null;

function validLocale(value: string | null): value is Locale
{
    return value === "en" || value === "th";
}

export function getEffectiveLocale(): Locale
{
    if (typeof window === "undefined") return "en";
    if (fallbackPreference) return fallbackPreference;
    try
    {
        const stored = window.localStorage.getItem(storageKey);
        if (validLocale(stored)) return stored;
    }
    catch
    {
        // Browser storage can be unavailable.
    }
    const languages = navigator.languages?.length ? navigator.languages : [navigator.language];
    for (const language of languages)
    {
        const base = language?.toLowerCase().split(/[-_]/)[0];
        if (validLocale(base ?? null)) return base as Locale;
    }
    return "en";
}

export function setLanguagePreference(locale: Locale): void
{
    fallbackPreference = locale;
    try
    {
        window.localStorage.setItem(storageKey, locale);
        fallbackPreference = null;
    }
    catch
    {
        // Keep the selection for this tab when storage is unavailable.
    }
    listeners.forEach((listener) => listener());
}

function subscribe(listener: () => void): () => void
{
    listeners.add(listener);
    function onStorage(event: StorageEvent): void
    {
        if (event.key === storageKey || event.key === null)
        {
            fallbackPreference = null;
            listener();
        }
    }
    window.addEventListener("storage", onStorage);
    return () =>
    {
        listeners.delete(listener);
        window.removeEventListener("storage", onStorage);
    };
}

export function useLanguagePreference(): Locale
{
    return useSyncExternalStore(subscribe, getEffectiveLocale, () => "en");
}
