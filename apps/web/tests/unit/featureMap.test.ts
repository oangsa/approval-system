import { readFileSync, statSync } from "node:fs";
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
    const paths = map.match(/(?<![\w.:/-])(?:[\w.-]+\/)+[\w.-]+|\b[\w.-]+\.(?:tsx?|js|json|md)\b/g) ?? [];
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
        expect(cells, row).toHaveLength(9);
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
