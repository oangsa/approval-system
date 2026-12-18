import { resolve } from "node:path";
import { ESLint } from "eslint";
import { expect, test } from "vitest";

const eslint = new ESLint({ cwd: resolve(import.meta.dirname, "../../../..") });
const web = "apps/web/app";
const api = "apps/api/src";

async function check(filePath: string, code: string, rule?: string)
{
    const [result] = await eslint.lintText(code, { filePath });
    expect(result?.messages.map((message) => message.ruleId), `${filePath}: ${code}`).toEqual(rule ? [rule] : []);
}

const database = ["drizzle-orm", "drizzle-orm/pg-core", "pg"];
const http = ["elysia", "@elysia/node"];
const layers = {
    Domains: [...database, ...http, "../Applications/Service", "../Infrastructures/Adapter", "../Presentations/Route"],
    Applications: [...database, ...http, "../Infrastructures/Adapter", "../Presentations/Route"],
    Infrastructures: [...http, "../Applications/Service", "../Presentations/Route"],
    Presentations: [...database, "../Infrastructures/Database/schema", "../Infrastructures/Database"],
};

test.each(Object.entries(layers))("%s rejects forbidden dependencies and re-exports", async (layer, sources) =>
{
    for (const source of sources)
    {
        await check(`${api}/${layer}/Probe.ts`, `import "${source}";`, "no-restricted-imports");
    }
    await check(`${api}/${layer}/index.ts`, `export * from "${sources[0]}";`, "no-restricted-imports");
});

test("contracts stay isolated and composition can wire database adapters", async () =>
{
    for (const source of ["react", ...database, ...http, "../../../apps/web/app/routes"])
    {
        await check("packages/contracts/src/probe.ts", `import "${source}";`, "no-restricted-imports");
    }
    await check(`${api}/Presentations/composition.ts`, 'import "../Infrastructures/Database/schema";');
});

test("UI isolation includes aliases, relative paths and directory barrels", async () =>
{
    for (const prefix of ["@", "~", "../..", "app"])
    {
        for (const folder of ["modules", "services", "api"])
        {
            for (const suffix of ["", "/example"])
            {
                await check(`${web}/components/ui/button.tsx`, `export * from "${prefix}/${folder}${suffix}";`, "no-restricted-imports");
            }
        }
    }
    await check(`${web}/components/ui/button.tsx`, 'import "@workflow/contracts";', "no-restricted-imports");
    await check(`${web}/components/ui/button.tsx`, 'import "~/lib/utils";');
});

test("routes stay thin and icon restrictions survive overlapping rules", async () =>
{
    for (const hook of ["useEffect", "useState", "useReducer"])
    {
        await check(`${web}/routes/home.tsx`, `import { ${hook} } from "react";\nexport { ${hook} };`, "no-restricted-imports");
    }
    for (const path of ["components/card", "components/ui/button", "routes/home"])
    {
        await check(`${web}/${path}.tsx`, 'import "react-icons/fa";', "no-restricted-imports");
        await check(`${web}/${path}.tsx`, 'import "lucide-react";');
    }
});

test.each(["components/Card.tsx", "modules/tasks/page.tsx", "modules/auth/session.ts", "api/client.ts"])("browser restrictions in %s", async (path) =>
{
    const transport = path.startsWith("api/");
    const sensitive = transport || path.startsWith("modules/auth/");
    for (const prefix of ["", "window.", "globalThis."])
    {
        const rule = prefix ? "no-restricted-properties" : "no-restricted-globals";
        for (const expression of ["fetch()", "setInterval()", "localStorage.clear()", "sessionStorage.clear()"])
        {
            const banned = expression.includes("Storage") ? sensitive : !transport;
            await check(`${web}/${path}`, `${prefix}${expression};`, banned ? rule : undefined);
        }
    }
});
