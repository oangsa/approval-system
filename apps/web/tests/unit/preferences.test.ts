import { describe, expect, test } from "vitest";
import {
    LANGUAGE_COOKIE_NAME,
    parseAcceptLanguage,
    parseCookieHeader,
    parseLanguageList,
    parseLanguagePreference,
    parseOptionalLanguagePreference,
    parseThemePreference,
    resolvePreferencesFromHeaders,
    resolvePreferencesFromRequest,
    resolveSsrPreferenceResolution,
    serializePreferenceCookie,
    THEME_COOKIE_NAME,
} from "../../app/modules/preferences/preferences";
import { loader as rootLoader } from "../../app/root";

describe("preference parsers and SSR resolution (PREF-01)", () =>
{
    test("parseThemePreference accepts system, light, dark and falls back safely", () =>
    {
        expect(parseThemePreference("system")).toBe("system");
        expect(parseThemePreference("light")).toBe("light");
        expect(parseThemePreference("dark")).toBe("dark");
        expect(parseThemePreference("DARK")).toBe("system");
        expect(parseThemePreference("invalid")).toBe("system");
        expect(parseThemePreference(null)).toBe("system");
        expect(parseThemePreference(undefined)).toBe("system");
        expect(parseThemePreference(123)).toBe("system");
    });

    test("parseLanguagePreference and parseOptionalLanguagePreference validate en and th", () =>
    {
        expect(parseOptionalLanguagePreference("en")).toBe("en");
        expect(parseOptionalLanguagePreference("th")).toBe("th");
        expect(parseOptionalLanguagePreference("TH")).toBeNull();
        expect(parseOptionalLanguagePreference("fr")).toBeNull();
        expect(parseOptionalLanguagePreference(undefined)).toBeNull();

        expect(parseLanguagePreference("en")).toBe("en");
        expect(parseLanguagePreference("th")).toBe("th");
        expect(parseLanguagePreference("fr")).toBe("en");
        expect(parseLanguagePreference(null)).toBe("en");
    });

    test("parseAcceptLanguage honors preference order, quality weights, and safe fallbacks", () =>
    {
        expect(parseAcceptLanguage("th-TH, en-US")).toBe("th");
        expect(parseAcceptLanguage("ja-JP, en-US, th-TH")).toBe("en");
        expect(parseAcceptLanguage("ja-JP, th-TH")).toBe("th");
        expect(parseAcceptLanguage("en;q=0.5, th;q=0.9")).toBe("th");
        expect(parseAcceptLanguage("th;q=0, en;q=0.8")).toBe("en");
        expect(parseAcceptLanguage("fr-FR, ja-JP")).toBe("en");
        expect(parseAcceptLanguage("*")).toBe("en");
        expect(parseAcceptLanguage("")).toBe("en");
        expect(parseAcceptLanguage(null)).toBe("en");
        expect(parseAcceptLanguage(undefined)).toBe("en");
    });

    test("parseLanguageList matches first supported browser language tag", () =>
    {
        expect(parseLanguageList(["th-TH", "en-US"])).toBe("th");
        expect(parseLanguageList(["ja-JP", "en-US", "th-TH"])).toBe("en");
        expect(parseLanguageList(["ja-JP", "th-TH"])).toBe("th");
        expect(parseLanguageList(["ja-JP"])).toBe("en");
        expect(parseLanguageList([])).toBe("en");
        expect(parseLanguageList(undefined)).toBe("en");
    });

    test("parseCookieHeader ignores prototype-pollution keys and handles malformed encoding safely", () =>
    {
        const cookies = parseCookieHeader("__proto__=polluted; constructor=bad; prototype=bad; workflow_theme=dark; workflow_lang=th; broken=%E0%A4%A");
        expect(cookies[THEME_COOKIE_NAME]).toBe("dark");
        expect(cookies[LANGUAGE_COOKIE_NAME]).toBe("th");
        expect(cookies.broken).toBe("%E0%A4%A");
        expect(Object.prototype.hasOwnProperty.call(cookies, "__proto__")).toBe(false);
        expect(Object.prototype.hasOwnProperty.call(cookies, "constructor")).toBe(false);
        expect(Object.prototype.hasOwnProperty.call(cookies, "prototype")).toBe(false);
        expect(({} as Record<string, unknown>).polluted).toBeUndefined();
    });

    test("resolvePreferencesFromHeaders prioritizes saved cookies over Accept-Language", () =>
    {
        expect(resolvePreferencesFromHeaders({
            cookie: "workflow_theme=dark; workflow_lang=th",
            acceptLanguage: "en-US,en;q=0.9",
        })).toEqual({ theme: "dark", language: "th" });

        expect(resolvePreferencesFromHeaders({
            cookie: "workflow_theme=light; workflow_lang=en",
            acceptLanguage: "th-TH,th;q=0.9",
        })).toEqual({ theme: "light", language: "en" });

        expect(resolvePreferencesFromHeaders({
            cookie: "workflow_theme=invalid; workflow_lang=fr",
            acceptLanguage: "th-TH,en-US;q=0.8",
        })).toEqual({ theme: "system", language: "th" });

        expect(resolvePreferencesFromHeaders({
            cookie: undefined,
            acceptLanguage: "ja-JP",
        })).toEqual({ theme: "system", language: "en" });
    });

    test("resolvePreferencesFromRequest and root loader resolve SSR state without exposing sensitive fields", async () =>
    {
        const reqNoHeaders = new Request("https://workflow.local/");
        expect(resolvePreferencesFromRequest(reqNoHeaders)).toEqual({ theme: "system", language: "en" });
        expect(resolveSsrPreferenceResolution(reqNoHeaders)).toEqual({
            preferences: { theme: "system", language: "en" },
            detectClientLanguage: true,
        });

        const reqAcceptThai = new Request("https://workflow.local/", {
            headers: { "accept-language": "th-TH,en-US;q=0.8" },
        });
        const loaderResult = await rootLoader({
            request: reqAcceptThai,
            params: {},
            context: {},
            url: new URL(reqAcceptThai.url),
            pattern: "/",
        });
        expect(loaderResult).toEqual({
            preferences: { theme: "system", language: "th" },
            detectClientLanguage: false,
        });
        expect(Object.keys(loaderResult)).toEqual(["preferences", "detectClientLanguage"]);

        const reqSavedCookie = new Request("https://workflow.local/", {
            headers: {
                cookie: "workflow_theme=dark; workflow_lang=en; refresh_token=secret-token",
                "accept-language": "th-TH",
            },
        });
        const cookieResult = await rootLoader({
            request: reqSavedCookie,
            params: {},
            context: {},
            url: new URL(reqSavedCookie.url),
            pattern: "/",
        });
        expect(cookieResult).toEqual({
            preferences: { theme: "dark", language: "en" },
            detectClientLanguage: false,
        });
        expect(JSON.stringify(cookieResult)).not.toContain("secret-token");
    });

    test("serializePreferenceCookie formats safe non-HttpOnly UI preference cookie attributes", () =>
    {
        expect(serializePreferenceCookie(THEME_COOKIE_NAME, "dark", true)).toBe("workflow_theme=dark; Path=/; Max-Age=31536000; SameSite=Lax; Secure");
        expect(serializePreferenceCookie(THEME_COOKIE_NAME, "dark", false)).toBe(
            "workflow_theme=dark; Path=/; Max-Age=31536000; SameSite=Lax",
        );
        expect(serializePreferenceCookie(LANGUAGE_COOKIE_NAME, "th")).toBe(
            "workflow_lang=th; Path=/; Max-Age=31536000; SameSite=Lax",
        );
    });
});
