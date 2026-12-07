export const THEME_PREFERENCES = ["system", "light", "dark"] as const;
export type ThemePreference = (typeof THEME_PREFERENCES)[number];
export type ResolvedTheme = "light" | "dark";

export const LANGUAGE_PREFERENCES = ["en", "th"] as const;
export type LanguagePreference = (typeof LANGUAGE_PREFERENCES)[number];

export interface IPreferences
{
    theme: ThemePreference;
    language: LanguagePreference;
}

export const THEME_COOKIE_NAME = "workflow_theme";
export const LANGUAGE_COOKIE_NAME = "workflow_lang";

export const DEFAULT_THEME: ThemePreference = "system";
export const DEFAULT_LANGUAGE: LanguagePreference = "en";
export const DEFAULT_PREFERENCES: IPreferences = {
    theme: DEFAULT_THEME,
    language: DEFAULT_LANGUAGE,
};

const PREFERENCE_COOKIE_MAX_AGE_SECONDS = 31536000;

export function parseThemePreference(value: unknown): ThemePreference
{
    if (value === "system" || value === "light" || value === "dark")
    {
        return value;
    }
    return DEFAULT_THEME;
}

export function parseOptionalLanguagePreference(value: unknown): LanguagePreference | null
{
    if (value === "en" || value === "th")
    {
        return value;
    }
    return null;
}

export function parseLanguagePreference(value: unknown): LanguagePreference
{
    return parseOptionalLanguagePreference(value) ?? DEFAULT_LANGUAGE;
}

interface ILanguageCandidate
{
    primary: string;
    quality: number;
    index: number;
}

export function parseLanguageList(tags: readonly string[] | null | undefined): LanguagePreference
{
    if (!tags?.length)
    {
        return DEFAULT_LANGUAGE;
    }

    for (const rawTag of tags)
    {
        if (typeof rawTag !== "string")
        {
            continue;
        }
        const tag = rawTag.trim().toLowerCase();
        if (!tag || tag === "*")
        {
            continue;
        }
        const primary = tag.split(/[-_]/)[0] ?? "";
        if (primary === "th")
        {
            return "th";
        }
        if (primary === "en")
        {
            return "en";
        }
    }

    return DEFAULT_LANGUAGE;
}

export function parseAcceptLanguage(headerValue: string | null | undefined): LanguagePreference
{
    if (!headerValue || typeof headerValue !== "string")
    {
        return DEFAULT_LANGUAGE;
    }

    const candidates: ILanguageCandidate[] = [];
    const parts = headerValue.split(",");

    for (let index = 0; index < parts.length; index += 1)
    {
        const rawPart = parts[index]?.trim();
        if (!rawPart)
        {
            continue;
        }
        const segments = rawPart.split(";");
        const tag = segments[0]?.trim().toLowerCase();
        if (!tag || tag === "*")
        {
            continue;
        }
        let quality = 1;
        let validQuality = true;
        for (let i = 1; i < segments.length; i += 1)
        {
            const param = segments[i]?.trim();
            if (!param)
            {
                continue;
            }
            const match = /^q\s*=\s*(.+)$/i.exec(param);
            if (match)
            {
                const parsed = Number(match[1]);
                if (!Number.isFinite(parsed) || parsed < 0 || parsed > 1)
                {
                    validQuality = false;
                }
                else
                {
                    quality = parsed;
                }
                break;
            }
        }
        if (!validQuality || quality <= 0)
        {
            continue;
        }
        const primary = tag.split(/[-_]/)[0] ?? "";
        if (primary)
        {
            candidates.push({ primary, quality, index });
        }
    }

    candidates.sort((left, right) =>
    {
        if (right.quality !== left.quality)
        {
            return right.quality - left.quality;
        }
        return left.index - right.index;
    });

    for (const candidate of candidates)
    {
        if (candidate.primary === "th")
        {
            return "th";
        }
        if (candidate.primary === "en")
        {
            return "en";
        }
    }

    return DEFAULT_LANGUAGE;
}

export function parseCookieHeader(cookieHeader: string | null | undefined): Record<string, string>
{
    const cookies = Object.create(null) as Record<string, string>;
    if (!cookieHeader || typeof cookieHeader !== "string")
    {
        return cookies;
    }

    for (const part of cookieHeader.split(";"))
    {
        const trimmed = part.trim();
        if (!trimmed)
        {
            continue;
        }
        const separatorIndex = trimmed.indexOf("=");
        if (separatorIndex <= 0)
        {
            continue;
        }
        const name = trimmed.slice(0, separatorIndex).trim();
        if (!name || name === "__proto__" || name === "constructor" || name === "prototype")
        {
            continue;
        }
        const rawValue = trimmed.slice(separatorIndex + 1).trim();
        try
        {
            cookies[name] = decodeURIComponent(rawValue);
        }
        catch
        {
            cookies[name] = rawValue;
        }
    }

    return cookies;
}

export function resolvePreferencesFromHeaders(headers: { cookie?: string | null; acceptLanguage?: string | null }): IPreferences
{
    const cookies = parseCookieHeader(headers.cookie);
    const theme = parseThemePreference(cookies[THEME_COOKIE_NAME]);
    const savedLanguage = parseOptionalLanguagePreference(cookies[LANGUAGE_COOKIE_NAME]);
    const language = savedLanguage ?? parseAcceptLanguage(headers.acceptLanguage);
    return { theme, language };
}

export interface ISsrPreferenceResolution
{
    preferences: IPreferences;
    detectClientLanguage: boolean;
}

export function resolveSsrPreferenceResolution(request: Pick<Request, "headers">): ISsrPreferenceResolution
{
    const cookieHeader = request.headers.get("cookie");
    const acceptLanguage = request.headers.get("accept-language");
    const cookies = parseCookieHeader(cookieHeader);
    const theme = parseThemePreference(cookies[THEME_COOKIE_NAME]);
    const savedLanguage = parseOptionalLanguagePreference(cookies[LANGUAGE_COOKIE_NAME]);
    const hasAcceptLanguage = Boolean(acceptLanguage?.trim());
    const language = savedLanguage ?? parseAcceptLanguage(acceptLanguage);

    return {
        preferences: { theme, language },
        detectClientLanguage: savedLanguage === null && !hasAcceptLanguage,
    };
}

export function resolvePreferencesFromRequest(request: Pick<Request, "headers">): IPreferences
{
    return resolvePreferencesFromHeaders({
        cookie: request.headers.get("cookie"),
        acceptLanguage: request.headers.get("accept-language"),
    });
}

export function serializePreferenceCookie(name: string, value: string, secure = false): string
{
    return `${name}=${encodeURIComponent(value)}; Path=/; Max-Age=${PREFERENCE_COOKIE_MAX_AGE_SECONDS}; SameSite=Lax${secure ? "; Secure" : ""}`;
}
