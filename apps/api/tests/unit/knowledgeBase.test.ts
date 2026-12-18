import { readdirSync, readFileSync, statSync } from "node:fs";
import { resolve } from "node:path";
import { expect, test } from "vitest";

const root = resolve(import.meta.dirname, "../../../..");
const read = (path: string) => readFileSync(resolve(root, path), "utf8").replaceAll("\r\n", "\n").trim();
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

test("knowledge routes cover each domain file once and point to existing sources", () =>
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
        for (const match of sources.matchAll(/`([^`]+)`/g)) checkPath(match[0].slice(1, -1));
        expect(file).toMatch(/^`docs\/knowledge\/[a-z0-9-]+\.md`$/);
        return file.slice(1, -1);
    });
    expect(domains.size).toBe(rows.length);
    expect(routes.sort()).toEqual(files);
});

test("knowledge lessons have unique titles, complete fields and traceable guardrails", () =>
{
    const titles = new Set<string>();
    for (const file of files)
    {
        const [intro = "", ...entries] = read(file).split(/^### /m);
        expect(intro.trim(), file).toMatch(/^# [^\n]+$/);
        expect(entries.length, file).toBeGreaterThan(0);
        for (const entry of entries)
        {
            const [title = "", ...lines] = entry.trimEnd().split("\n");
            expect(title, file).toMatch(/\S/);
            const key = title.trim().toLowerCase();
            expect(titles.has(key), title).toBe(false);
            titles.add(key);
            expect(lines, title).toHaveLength(4);
            for (const [i, label] of ["Symptom", "Root cause", "Prevention", "Guardrail"].entries())
            {
                expect(lines[i], title).toMatch(new RegExp("^- \\*\\*" + label + ":\\*\\* +\\S"));
            }
            const guard = (lines[3] ?? "").slice("- **Guardrail:** ".length);
            if (/^Prose only — \S/.test(guard)) continue;
            expect(guard, title).toMatch(/^`[^`]+`$/);
            const path = guard.slice(1, -1);
            expect(path).toMatch(/(?:\.(?:test|spec)\.tsx?$|\/migrations\/[^/]+\.sql$|^eslint\.config\.js$)/);
            expect(checkPath(path).isFile(), path).toBe(true);
        }
    }
});
