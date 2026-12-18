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

interface IAllowedSuppression
{
    file: string;
    directive: string;
    reason: string;
    issue: string;
}

const ALLOWED_SUPPRESSIONS: readonly IAllowedSuppression[] = [];

function suppressionViolations(sources: readonly { file: string; lines: string[] }[], allowed: readonly IAllowedSuppression[]): string[]
{
    const violations: string[] = [];
    const remaining = [...allowed];
    for (const { file, lines } of sources)
    {
        lines.forEach((line, index) =>
        {
            if (!/(?:\beslint-(?:disable)\b|@ts-(?:expect-error|ignore)\b)/.test(line)) return;
            const match = remaining.findIndex((entry) => entry.file === file && entry.directive === line.trim()
                && entry.reason.trim() && /^#[1-9]\d*$/.test(entry.issue));
            if (match < 0) violations.push(`${file}:${index + 1}`);
            else remaining.splice(match, 1);
        });
    }
    return [...violations, ...remaining.map((entry) => `Invalid or unused exception: ${entry.file}`)];
}

test.each(["eslint-" + "disable", "@ts-" + "expect-error", "@ts-" + "ignore"])("requires exact documented exceptions for %s", (name) =>
{
    const file = "example.ts";
    const directive = `// ${name}`;
    const sources = [{ file, lines: [directive] }];
    const entry = { file, directive, reason: "Upstream typing defect", issue: "#25" };
    expect(suppressionViolations(sources, [])).toEqual(["example.ts:1"]);
    expect(suppressionViolations(sources, [entry])).toEqual([]);
    for (const change of [{ file: "other.ts" }, { directive: directive + "-line" }, { reason: " " }, { issue: "" }, { issue: "25" }, { issue: "#0" }])
    {
        expect(suppressionViolations(sources, [{ ...entry, ...change }])).toContain("example.ts:1");
    }
    expect(suppressionViolations([{ file, lines: [directive, directive] }], [entry])).toEqual(["example.ts:2"]);
});

test("workspace TypeScript contains no lint or type suppression directives", () =>
{
    const sources = files.filter((file) => /^(apps|packages)[\\/].*\.tsx?$/.test(file));
    expect(sources.length).toBeGreaterThan(0);
    expect(ALLOWED_SUPPRESSIONS).toEqual([]);
    expect(suppressionViolations(sources.map((file) => ({ file, lines: lines(file) })), ALLOWED_SUPPRESSIONS)).toEqual([]);
});
