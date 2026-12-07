import { randomUUID } from "node:crypto";
import { cp, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import postgres from "postgres";
import { drizzle } from "drizzle-orm/postgres-js";
import { migrate } from "drizzle-orm/postgres-js/migrator";
import { expect, test } from "vitest";
import { assertTestDatabaseTarget } from "../../src/Infrastructures/Database/testDatabaseTargetGuard";

test("B02 populated legacy names block migration safely until explicit synthetic correction and retry", async () =>
{
    const target = new URL(assertTestDatabaseTarget());
    const owner = postgres(target.toString(), { max: 1 });
    const name = `workflow_department_names_${randomUUID().replaceAll("-", "")}`;
    target.pathname = "/" + name;
    const client = postgres(target.toString(), { max: 1, onnotice: () =>
{} });
    const folder = await mkdtemp(join(tmpdir(), "department-name-migration-"));
    const source = fileURLToPath(new URL("../../src/Infrastructures/Database/migrations/", import.meta.url));
    const journal = JSON.parse(await readFile(join(source, "meta/_journal.json"), "utf8")) as { entries: { idx: number }[] };
    try
    {
        await owner.unsafe(`CREATE DATABASE "${name}"`);
        await cp(source, folder, { recursive: true });
        await writeFile(join(folder, "meta/_journal.json"), JSON.stringify({ ...journal, entries: journal.entries.filter((entry) => entry.idx <= 20) }));
        await migrate(drizzle(client), { migrationsFolder: folder });
        const ids = [randomUUID(), randomUUID()];
        for (const id of ids) await client`INSERT INTO departments(id,code,name) VALUES (${id},${id},'Synthetic legacy duplicate')`;
        const before = await client`SELECT id,code,name,is_active,version FROM departments ORDER BY id`;
        await expect(migrate(drizzle(client), { migrationsFolder: source })).rejects.toMatchObject({ cause: { code: "23505" } });
        expect(await client`SELECT id,code,name,is_active,version FROM departments ORDER BY id`).toEqual(before);
        expect((await client`SELECT count(*)::int AS count FROM drizzle.__drizzle_migrations`)[0]!.count).toBe(21);
        // Explicit correction of synthetic fixture data; the migration itself never renames rows.
        await client`UPDATE departments SET name='Synthetic explicitly corrected name' WHERE id=${ids[1]!}`;
        await migrate(drizzle(client), { migrationsFolder: source });
        await migrate(drizzle(client), { migrationsFolder: source });
        expect((await client`SELECT id FROM departments ORDER BY id`).map((row) => row.id)).toEqual([...ids].sort());
        expect((await client`SELECT count(*)::int AS count FROM pg_constraint WHERE conname='departments_name_unique'`)[0]!.count).toBe(1);
        expect((await client`SELECT count(*)::int AS count FROM drizzle.__drizzle_migrations`)[0]!.count).toBe(journal.entries.length);
    }
    finally
    {
        await client.end();
        await owner.unsafe(`DROP DATABASE IF EXISTS "${name}"`); await owner.end();
        await rm(folder, { recursive: true, force: true });
    }
}, 30_000);
