import { expect, test } from "vitest";
import { en } from "../../app/lib/i18n/en";
import { th } from "../../app/lib/i18n/th";

type Catalog = Record<string, string>;

function placeholders(value: string): string[]
{
    return (value.match(/\{(\w+)\}/g) ?? []).sort();
}

function checkParity(name: string, english: Catalog | undefined, thai: Catalog | undefined): void
{
    test(name, () =>
    {
        if (!english || !thai)
        {
            throw new Error(`Missing ${english ? "TH" : "EN"} catalog in ${name}`);
        }
        const keys = new Set([...Object.keys(english), ...Object.keys(thai)]);
        expect(keys.size).toBeGreaterThan(0);
        for (const key of keys)
        {
            const left = english[key];
            const right = thai[key];
            expect.soft(left, `en: ${key}`).toMatch(/\S/);
            expect.soft(right, `th: ${key}`).toMatch(/\S/);
            if (typeof left === "string" && typeof right === "string")
            {
                expect.soft(placeholders(right), key).toEqual(placeholders(left));
            }
        }
    });
}

checkParity("composed EN/TH dictionaries", en, th);

const modules = import.meta.glob<Record<string, Catalog>>("../../app/lib/i18n/**/*Messages.ts", { eager: true });
for (const [path, messages] of Object.entries(modules))
{
    const prefix = path.slice(path.lastIndexOf("/") + 1, -"Messages.ts".length);
    checkParity(path, messages[`${prefix}En`], messages[`${prefix}Th`]);
}
