import { useCallback, useMemo } from "react";
import { usePreferences } from "~/modules/preferences/preferencesContext";
import type { LanguagePreference } from "~/modules/preferences/preferences";
import { en, type TranslationKey } from "./en";
import { th } from "./th";

export type Locale = LanguagePreference;
export type TranslationParams = Record<string, string | number>;
export type { TranslationKey };

export const dictionaries: Record<Locale, Record<TranslationKey, string>> = {
    en,
    th,
};

export function interpolate(template: string, params?: TranslationParams): string
{
    if (!params)
    {
        return template;
    }
    return template.replace(/\{(\w+)\}/g, (match, key: string) =>
    {
        if (Object.prototype.hasOwnProperty.call(params, key))
        {
            return String(params[key]);
        }
        return match;
    });
}

export function translate(locale: Locale, key: TranslationKey, params?: TranslationParams): string
{
    const dictionary = dictionaries[locale] ?? dictionaries.en;
    const template = dictionary[key] ?? dictionaries.en[key];
    return interpolate(template, params);
}

export function createTranslator(locale: Locale): (key: TranslationKey, params?: TranslationParams) => string
{
    return (key, params) => translate(locale, key, params);
}

export interface II18nContext
{
    locale: Locale;
    setLocale(locale: Locale): void;
    t(key: TranslationKey, params?: TranslationParams): string;
}

export function useLocale(): Locale
{
    return usePreferences().language;
}

export function useI18n(): II18nContext
{
    const { language, setLanguage } = usePreferences();
    const t = useCallback((key: TranslationKey, params?: TranslationParams) => translate(language, key, params), [language]);
    return useMemo<II18nContext>(() => ({
        locale: language,
        setLocale: setLanguage,
        t,
    }), [language, setLanguage, t]);
}
