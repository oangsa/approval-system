import { readdirSync, readFileSync } from "node:fs";
import { basename, join, resolve } from "node:path";
import { expect, test } from "vitest";

const root = resolve(import.meta.dirname, "../../../..");
const excluded = new Set(["node_modules", ".git", ".react-router", "dist", "build", "coverage", "artifacts"]);

function repositoryFiles(directory = ""): string[]
{
    return readdirSync(resolve(root, directory), { withFileTypes: true }).flatMap((entry): string[] =>
    {
        const path = join(directory, entry.name);
        if (entry.isDirectory())
        {
            return excluded.has(entry.name) ? [] : repositoryFiles(path);
        }
        return [path];
    });
}

const files = repositoryFiles().sort();

function lines(path: string): string[]
{
    return readFileSync(resolve(root, path), "utf8").split(/\r?\n/);
}

test("only the root contains AGENTS.md", () =>
{
    expect(files.filter((file) => /(^|[\\/])AGENTS\.md$/.test(file))).toEqual(["AGENTS.md"]);
});

test("the retired AI assistance log stays absent", () =>
{
    expect(files.some((file) => basename(file) === "ai_use.md")).toBe(false);
});

test("Prettier excludes TypeScript", () =>
{
    expect(lines(".prettierignore")).toEqual(expect.arrayContaining(["**/*.ts", "**/*.tsx"]));
});

test("workspace TypeScript contains no lint or type suppression directives", () =>
{
    const suppression = /(?:\beslint-(?:disable)\b|@ts-(?:expect-error|ignore)\b)/;
    const violations: string[] = [];
    const sources = files.filter((file) => /^(apps|packages)[\\/].*\.tsx?$/.test(file));
    expect(sources.length).toBeGreaterThan(0);
    for (const file of sources)
    {
        lines(file).forEach((line, index) =>
        {
            if (suppression.test(line))
            {
                violations.push(`${file}:${index + 1}`);
            }
        });
    }
    expect(violations).toEqual([]);
});
