import type { Locale } from "./index";

/** Reads only non-sensitive root preference data for public SSR metadata. */
export function routeLocale(matches: readonly { id: string; data: unknown }[]): Locale
{
    const data = matches.find((match) => match.id === "root")?.data;
    if (data && typeof data === "object" && "preferences" in data)
    {
        const preferences = data.preferences;
        if (preferences && typeof preferences === "object" && "language" in preferences && preferences.language === "th")
        {
            return "th";
        }
    }
    return "en";
}
