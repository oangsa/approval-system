import { readdirSync, readFileSync, statSync } from "node:fs";
import { resolve } from "node:path";
import { expect, test } from "vitest";

const root = resolve(import.meta.dirname, "../../../..");
const read = (path: string) => readFileSync(resolve(root, path), "utf8").replaceAll("\r\n", "\n");
const index = read("docs/KNOWLEDGE.md");
const files = readdirSync(resolve(root, "docs/knowledge"))
    .filter((name) => name.endsWith(".md"))
    .map((name) => "docs/knowledge/" + name).sort();

function checkPath(path: string)
{
    expect(path).toMatch(/^[\w.-]+(?:\/[\w.-]+)*$/);
    expect(path.split("/")).not.toContain("..");
    const entry = statSync(resolve(root, path));
    expect(entry.isDirectory() || entry.isFile(), path).toBe(true);
    return entry;
}

function parseRoutes()
{
    const table = index.split("## Knowledge Routing Table\n")[1]?.split("\n## ")[0];
    const [header, separator, ...rows] = table?.trim().split("\n") ?? [];
    expect(header).toBe("| Domain | Load When (Symptoms / Tasks) | Source Paths | Knowledge File |");
    expect(separator).toMatch(/^(?:\| *-+ *){4}\|$/);
    expect(rows.length).toBeGreaterThan(0);
    const domains = new Set<string>();
    const routes = rows.map((row) =>
    {
        const cells = row.split("|").map((cell) => cell.trim());
        expect(cells, row).toEqual(["", expect.stringMatching(/\S/), expect.stringMatching(/\S/), expect.any(String), expect.any(String), ""]);
        const [, domain = "", , sources = "", file = ""] = cells;
        domains.add(domain.toLowerCase());
        expect(sources).toMatch(/^`[^`]+`(?: +`[^`]+`)*$/);
        const paths = sources.split(/ +/).map((source) =>
        {
            const path = source.slice(1, -1);
            return { path, directory: checkPath(path).isDirectory() };
        });
        expect(file).toMatch(/^`docs\/knowledge\/[a-z0-9-]+\.md`$/);
        return { file: file.slice(1, -1), paths };
    });
    expect(domains.size).toBe(rows.length);
    return routes;
}

function resolveRoutes(...changes: string[])
{
    const matches = new Set<string>();
    for (const { file, paths } of parseRoutes())
    {
        if (paths.some(({ path, directory }) => changes.some((change) =>
            change === path || (directory && change.startsWith(path + "/")))))
        {
            matches.add(file);
        }
    }
    return [...matches].sort();
}

test("knowledge routes cover each domain file once and point to existing sources", () =>
{
    expect(parseRoutes().map(({ file }) => file).sort()).toEqual(files);
});

const decisions = "docs/knowledge/decisions.md";
const polling = "docs/knowledge/polling.md";
const rules = "apps/api/src/Domains/Approvals/DecisionRules.ts";
const provider = "apps/web/app/modules/notifications/NotificationProvider.tsx";

test.each([
    [rules, decisions],
    ["apps/api/src/Applications/Approvals/DecisionService.ts", decisions],
    ["apps/api/src/Infrastructures/Database/Repositories/DecisionRepository.ts", decisions],
    ["apps/api/src/Infrastructures/Database/migrations/0014_jittery_mysterio.sql", decisions],
    ["apps/web/app/lib/visiblePolling.ts", polling],
    [provider, polling],
])("routes %s to its domain", (path, file) =>
{
    expect(resolveRoutes(path)).toEqual([file]);
});

test("changes across subsystems load each matching domain once", () =>
{
    expect(resolveRoutes(rules, provider, rules, "apps/web/app/lib/visiblePolling.ts")).toEqual([decisions, polling]);
});

test("unmapped paths and similar prefixes leave routing to the fallback", () =>
{
    expect(resolveRoutes("README.md", "apps/web/app/modules/notifications-old/index.ts",
        "apps/web/app/lib/visiblePolling.ts.bak")).toEqual([]);
});

test("knowledge files stay within their line budgets", () =>
{
    for (const file of ["docs/KNOWLEDGE.md", ...files])
    {
        const lines = read(file).replace(/\n$/, "").split("\n");
        expect(lines.length, file).toBeLessThanOrEqual(file === "docs/KNOWLEDGE.md" ? 120 : 200);
    }
});

test("knowledge lessons have unique IDs and titles, complete fields and traceable guardrails", () =>
{
    const required = ["Symptom", "Root cause", "Prevention", "Guardrail"];
    const allowed = [...required, "Preconditions", "Boundary", "Evidence", "Related"];
    const ids = new Set<string>();
    const titles = new Set<string>();
    for (const file of files)
    {
        const [intro = "", ...entries] = read(file).split(/^### /m);
        expect(intro.trim(), file).toMatch(/^# [^\n]+$/);
        expect(entries.length, file).toBeGreaterThan(0);
        for (const entry of entries)
        {
            const [heading = "", ...lines] = entry.trimEnd().split("\n");
            const lesson = /^(KB-[A-Z0-9]+-\d{3}): (\S.*)$/.exec(heading);
            expect(lesson, heading).not.toBeNull();
            const [, id = "", title = ""] = lesson ?? [];
            expect(ids.has(id), id).toBe(false);
            ids.add(id);
            const key = title.trim().toLowerCase();
            expect(titles.has(key), title).toBe(false);
            titles.add(key);

            const fields = new Map<string, string>();
            for (const line of lines)
            {
                const field = /^- \*\*([^:]+):\*\* +(\S.*)$/.exec(line);
                expect(field, heading + " — " + line).not.toBeNull();
                const [, label = "", value = ""] = field ?? [];
                expect(allowed, heading).toContain(label);
                expect(fields.has(label), heading + " — " + label).toBe(false);
                fields.set(label, value.trimEnd());
            }
            expect([...fields.keys()], heading).toEqual(expect.arrayContaining(required));
            const guard = fields.get("Guardrail") ?? "";
            if (/^Prose only — \S/.test(guard)) continue;
            expect(guard, title).toMatch(/^`[^`]+`$/);
            const path = guard.slice(1, -1);
            expect(path).toMatch(/(?:\.(?:test|spec)\.tsx?$|\/migrations\/[^/]+\.sql$|^eslint\.config\.js$)/);
            expect(checkPath(path).isFile(), path).toBe(true);
        }
    }
});
