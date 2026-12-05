import { usePreferences } from "./preferencesContext";

export type Locale = "en" | "th";

export function useLanguagePreference(): Locale
{
    return usePreferences().language;
}
