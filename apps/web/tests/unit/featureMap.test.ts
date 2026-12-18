import { readdirSync, readFileSync, statSync } from "node:fs";
import ts from "typescript";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { expect, test } from "vitest";
import routes from "../../app/routes";
import type { RouteConfigEntry } from "@react-router/dev/routes";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "../../../..");
const map = readFileSync(resolve(root, "docs/feature-map.md"), "utf8");
const rows = map.split("\n").filter((line) => line.startsWith("| ")).slice(2);

test("feature map references existing repository paths and browser specs", () =>
{
    const pathColumns = map.split("\n").map((line) => line.startsWith("| ") ? line.split("|").slice(0, 9).join("|") : line);
    const paths = pathColumns.join("\n").match(/(?<![\w.:/-])(?:[\w.-]+\/)+[\w.-]+|\b[\w.-]+\.(?:tsx?|js|json|md)\b/g) ?? [];
    expect(paths.length).toBeGreaterThan(0);
    for (const path of new Set(paths))
    {
        if (path.startsWith("artifacts/playwright/")) continue;
        const entry = statSync(resolve(root, path));
        expect(entry.isFile() || (!path.includes(".") && entry.isDirectory()), path).toBe(true);
    }
    for (const row of rows)
    {
        const cells = row.split("|");
        expect(cells, row).toHaveLength(11);
        expect(cells[6], row).toMatch(/GAP.*npm test -- |npm run test:e2e -- e2e\/[\w./-]+\.spec\.ts`/);
    }
});

test("every registered route has a feature row with its URL and wrapper", () =>
{
    function checkRoutes(entries: RouteConfigEntry[], parent = "")
    {
        for (const entry of entries)
        {
            const path = [parent, entry.path].filter(Boolean).join("/");
            const file = `\`apps/web/app/${entry.file}\``;
            const url = entry.index || entry.path ? `\`/${path}\`` : "";
            expect(rows.some((row) =>
            {
                const cell = row.split("|")[2] ?? "";
                return cell.split("<br>").some((route) => route.includes(file) && route.includes(url));
            }), `${url} ${file}`).toBe(true);
            if (entry.children) checkRoutes(entry.children, path);
        }
    }
    checkRoutes(routes);
});

function browserTitles(path: string): Set<string>
{
    const source = ts.createSourceFile(path, readFileSync(resolve(root, path), "utf8"), ts.ScriptTarget.Latest);
    const titles = new Set<string>();
    function visit(node: ts.Node): void
    {
        if (ts.isCallExpression(node) && ["test", "test.describe"].includes(node.expression.getText(source)))
        {
            const title = node.arguments[0];
            if (title && (ts.isStringLiteralLike(title) || ts.isTemplateExpression(title)))
            {
                titles.add(title.getText(source).slice(1, -1));
            }
        }
        ts.forEachChild(node, visit);
    }
    visit(source);
    return titles;
}

test("coverage cites exact browser cases or gives manual verification steps", () =>
{
    const cases = new Map<string, Set<string>>();
    for (const row of rows)
    {
        const cells = row.split("|").map((cell) => cell.trim());
        const status = cells[8]!;
        const [ids, ...references] = cells[9]!.split("<br>");
        expect(["COVERED", "PARTIAL", "GAP", "NOT VERIFIED"], row).toContain(status);
        expect(ids, row).toMatch(/^(?:N?FR|BR)-\d{3}(?:, (?:N?FR|BR)-\d{3})*$/);
        if (status === "GAP" || status === "NOT VERIFIED")
        {
            expect(references.join(" "), row).toMatch(/^Manual check: \S.+/);
            continue;
        }
        const path = cells[6]!.match(/e2e\/[\w-]+\.spec\.ts/)?.[0];
        expect(path, row).toBeDefined();
        const titles = cases.get(path!) ?? browserTitles(path!);
        cases.set(path!, titles);
        expect(references.length, row).toBeGreaterThan(0);
        for (const reference of references)
        {
            expect(reference, row).toMatch(/^`[^`]+`$/);
            expect(titles, path).toContain(reference.slice(1, -1));
        }
    }
});

test("cited requirements exist in the specification tree", () =>
{
    const directory = resolve(root, "docs/specs");
    const requirements = /(?<!-)\b(?:N?FR|BR|AC|FT|UI-AC)-\d+\b/g;
    const known = new Set(readdirSync(directory, { recursive: true, encoding: "utf8" })
        .filter((file) => file.endsWith(".md"))
        .flatMap((file) => readFileSync(resolve(directory, file), "utf8").match(requirements) ?? []));
    for (const id of map.match(requirements) ?? []) expect(known).toContain(id);
});
