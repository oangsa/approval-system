import { randomUUID } from "node:crypto";
import { mkdtemp, mkdir, readFile, writeFile, rm, copyFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import postgres from "postgres";
import { drizzle } from "drizzle-orm/postgres-js";
import { migrate } from "drizzle-orm/postgres-js/migrator";
import { expect, test } from "vitest";
import { assertTestDatabaseTarget } from "../../src/Infrastructures/Database/testDatabaseTargetGuard";
import { seededDefinition } from "../../src/Infrastructures/Database/seedRequests";

const source = fileURLToPath(new URL("../../src/Infrastructures/Database/migrations", import.meta.url));

test("0018/0019 preserve populated synthetic legacy data, recover failed transactions and retain runtime permissions", async () =>
{
    // Only the guarded loopback test cluster may administer this newly named database.
    // All legacy data, migration connections and roles are isolated from workflow_test.
    const guardedUrl = assertTestDatabaseTarget();
    const suffix = randomUUID().replaceAll("-", "");
    const name = `workflow_legacy_${suffix}`;
    const runtime = `legacy_runtime_${suffix}`;
    const migrator = `legacy_migrator_${suffix}`;
    const admin = postgres(guardedUrl, { max: 1 });
    const isolatedUrl = new URL(guardedUrl);
    isolatedUrl.pathname = `/${name}`;
    const client = postgres(isolatedUrl.toString(), { max: 1 });
    const folder = await mkdtemp(join(tmpdir(), "reviewer-legacy-"));
    const journal = JSON.parse(await readFile(join(source, "meta/_journal.json"), "utf8")) as { entries: { idx: number; tag: string }[] };
    async function prepare(lastIndex: number, failLast = false)
    {
        await mkdir(join(folder, "meta"), { recursive: true });
        const entries = journal.entries.filter((entry) => entry.idx <= lastIndex);
        await writeFile(join(folder, "meta/_journal.json"), JSON.stringify({ ...journal, entries }));
        for (const entry of entries) await copyFile(join(source, `${entry.tag}.sql`), join(folder, `${entry.tag}.sql`));
        if (failLast)
        {
            const target = join(folder, `${entries.at(-1)!.tag}.sql`);
            await writeFile(target, await readFile(target, "utf8") + "\n--> statement-breakpoint\nSELECT 1 / 0;\n");
        }
    }
    async function snapshot()
    {
        const rows: Record<string, unknown> = {};
        for (const table of ["users", "requests", "request_revisions", "request_items", "approval_cycles", "approval_stages", "approval_slots", "approval_decisions", "audit_events", "outbox_events"])
        {
            const omit = table === "approval_slots" ? "- 'created_at' - 'updated_at'" : table === "approval_decisions" ? "- 'acting_for_id' - 'delegation_id'" : table === "users" ? "- 'version'" : "";
            rows[table] = (await client.unsafe(`SELECT coalesce(jsonb_agg(to_jsonb(t) ${omit} ORDER BY id), '[]'::jsonb) AS rows FROM public.${table} t`))[0]!.rows;
        }
        return rows;
    }
    try
    {
        await admin.unsafe(`CREATE DATABASE "${name}"`);
        await prepare(17);
        await migrate(drizzle(client), { migrationsFolder: folder });
        await client`INSERT INTO roles(code) VALUES ('REQUESTER'), ('REVIEWER'), ('ADMINISTRATOR')`;
        // Build legacy rows using explicit historical columns, independently of
        // additions to the current Drizzle users/departments representations.
        const item = { owner: { id: randomUUID() }, original: { id: randomUUID() }, delegate: { id: randomUUID() }, typeId: randomUUID(), versionId: randomUUID() };
        for (const [actor, role] of [[item.owner, "REQUESTER"], [item.original, "REVIEWER"], [item.delegate, "REVIEWER"]] as const)
        {
            await client`INSERT INTO users(id,email,display_name,password_hash) VALUES (${actor.id},${actor.id + "@example.test"},'Synthetic legacy identity','not-for-login')`;
            await client`INSERT INTO user_roles(user_id,role_code) VALUES (${actor.id},${role})`;
        }
        await client`INSERT INTO request_types(id,code) VALUES (${item.typeId},${"LEGACY_" + item.typeId})`;
        await client`INSERT INTO request_type_versions(id,type_id,version_number,definition) VALUES (${item.versionId},${item.typeId},1,${JSON.stringify({ ...seededDefinition, id: item.typeId, versionId: item.versionId })}::jsonb)`;
        await client`UPDATE request_types SET published_version_id=${item.versionId} WHERE id=${item.typeId}`;
        await client`INSERT INTO approval_policy_versions(id,code,version_number,type_id,priority,stages) VALUES (${randomUUID()},${"LEGACY_" + item.typeId},1,${item.typeId},1,'[{"stageNumber":1,"reviewerAssignmentKeys":["management"]},{"stageNumber":2,"reviewerAssignmentKeys":["management"]}]')`;
        const request = randomUUID(), revision = randomUUID(), cycle = randomUUID();
        const firstStage = randomUUID(), waitingStage = randomUUID();
        const approved = randomUUID(), actionable = randomUUID(), waiting = randomUUID(), decision = randomUUID();
        const [policy] = await client`SELECT id FROM approval_policy_versions WHERE type_id = ${item.typeId}`;
        const created = "2026-01-01T00:00:00Z", activated = "2026-01-01T01:00:00Z", decided = "2026-01-01T02:00:00Z", due = "2026-01-02T00:00:00Z";
        await client`INSERT INTO requests(id,requester_id,type_id,title,justification,priority) VALUES (${request},${item.owner.id},${item.typeId},'Synthetic legacy workflow','Migration preservation','HIGH')`;
        await client`INSERT INTO request_revisions(id,request_id,type_id,form_definition_version_id,revision_number,fields)
            VALUES (${revision},${request},${item.typeId},${item.versionId},1,'{"category":"OPERATIONS"}')`;
        await client`INSERT INTO request_items(id,revision_id,description,quantity,unit_amount,total_amount) VALUES (${randomUUID()},${revision},'Synthetic legacy item',2,10,20)`;
        await client`INSERT INTO approval_cycles(id,request_id,revision_id,policy_version_id,snapshot,created_at)
            VALUES (${cycle},${request},${revision},${policy!.id},'{"policy":{"stages":[{"stageNumber":1},{"stageNumber":2}]},"assignments":[]}',${created})`;
        await client`INSERT INTO approval_stages(id,cycle_id,stage_number,status,sla_business_minutes,activated_at)
            VALUES (${firstStage},${cycle},1,'ACTIVE',480,${activated}),(${waitingStage},${cycle},2,'WAITING',480,null)`;
        await client`INSERT INTO approval_slots(id,stage_id,reviewer_id,assignment_key,status,version,due_at) VALUES
            (${approved},${firstStage},${item.original.id},'management','APPROVED',1,${due}),
            (${actionable},${firstStage},${item.delegate.id},'management','ACTIONABLE',0,${due}),
            (${waiting},${waitingStage},${item.original.id},'management','WAITING',0,null)`;
        await client`INSERT INTO approval_decisions(id,slot_id,actor_id,decision,decided_at) VALUES (${decision},${approved},${item.original.id},'APPROVE',${decided})`;
        await client`INSERT INTO audit_events(id,request_id,actor_id,event_type,revision_id,cycle_id,decision_id)
            VALUES (${randomUUID()},${request},${item.original.id},'DECISION_APPROVE',${revision},${cycle},${decision})`;
        await client`INSERT INTO outbox_events(id,event_key,event_type,payload) VALUES (${randomUUID()},${`decision:${decision}`},'DECISION_APPROVE',${JSON.stringify({ requestId: request, cycleId: cycle })}::jsonb)`;
        await client`UPDATE request_revisions SET submitted_at=${created},submitted_by=${item.owner.id} WHERE id=${revision}`;
        await client`UPDATE requests SET status='PENDING',version=1,submitted_at=${created},submitted_revision_id=${revision},current_cycle_id=${cycle} WHERE id=${request}`;
        const legacy = await snapshot();
        expect((legacy.approval_slots as unknown[])).toHaveLength(3);
        expect((legacy.approval_decisions as unknown[])).toHaveLength(1);

        // Inject a controlled failure only into a temporary copy, using the real migrator.
        await prepare(18, true);
        await expect(migrate(drizzle(client), { migrationsFolder: folder })).rejects.toMatchObject({ cause: { code: "22012" } });
        expect((await client`SELECT to_regclass('public.assignment_events') AS table`)[0]!.table).toBeNull();
        expect(await snapshot()).toEqual(legacy);
        expect((await client`SELECT count(*)::int AS count FROM drizzle.__drizzle_migrations`)[0]!.count).toBe(18);

        await prepare(18);
        await migrate(drizzle(client), { migrationsFolder: folder });
        const beforeBackfill = await client`SELECT id,created_at,updated_at FROM approval_slots ORDER BY id`;
        await prepare(19, true);
        await expect(migrate(drizzle(client), { migrationsFolder: folder })).rejects.toMatchObject({ cause: { code: "22012" } });
        expect(await client`SELECT id,created_at,updated_at FROM approval_slots ORDER BY id`).toEqual(beforeBackfill);
        expect((await client`SELECT count(*)::int AS count FROM pg_trigger WHERE tgname IN ('immutable_assignment_event','immutable_assignment_reply','immutable_delegation_grant','immutable_bulk_outcomes')`)[0]!.count).toBe(0);
        expect((await client`SELECT count(*)::int AS count FROM drizzle.__drizzle_migrations`)[0]!.count).toBe(19);
        await prepare(19);
        await migrate(drizzle(client), { migrationsFolder: folder });
        await migrate(drizzle(client), { migrationsFolder: folder });
        expect((await client`SELECT count(*)::int AS count FROM drizzle.__drizzle_migrations`)[0]!.count).toBe(20);
        expect(await snapshot()).toEqual(legacy);
        const slots = await client`SELECT id,created_at,updated_at FROM approval_slots`;
        for (const [id, updated] of [[approved, decided], [actionable, activated], [waiting, created]])
        {
            const slot = slots.find((row) => row.id === id)!;
            expect(new Date(slot.created_at).toISOString()).toBe(new Date(created).toISOString());
            expect(new Date(slot.updated_at).toISOString()).toBe(new Date(updated!).toISOString());
        }
        expect(await client`SELECT acting_for_id,delegation_id FROM approval_decisions`).toEqual([{ acting_for_id: null, delegation_id: null }]);
        for (const table of ["assignment_events", "assignment_idempotency_records", "reviewer_delegations", "bulk_decision_batches"])
        {
            expect((await client.unsafe(`SELECT count(*)::int AS count FROM ${table}`))[0]!.count).toBe(0);
        }

        // Current grant scripts also cover later features. Apply their prerequisite
        // migrations only after proving the original 0018/0019 preservation checks.
        await prepare(20, true);
        await expect(migrate(drizzle(client), { migrationsFolder: folder })).rejects.toMatchObject({ cause: { code: "22012" } });
        expect((await client`SELECT to_regclass('public.account_recovery_proofs') AS table`)[0]!.table).toBeNull();
        expect((await client`SELECT count(*)::int AS count FROM information_schema.columns WHERE table_schema='public' AND table_name IN ('users','departments') AND column_name='version'`)[0]!.count).toBe(0);
        expect(await snapshot()).toEqual(legacy);
        await prepare(21);
        await migrate(drizzle(client), { migrationsFolder: folder });
        await migrate(drizzle(client), { migrationsFolder: folder });
        expect((await client`SELECT count(*)::int AS count FROM users WHERE version<>0`)[0]!.count).toBe(0);
        expect((await client`SELECT count(*)::int AS count FROM departments WHERE version<>0`)[0]!.count).toBe(0);
        expect((await client`SELECT count(*)::int AS count FROM account_recovery_proofs`)[0]!.count).toBe(0);
        expect((await client`SELECT count(*)::int AS count FROM drizzle.__drizzle_migrations`)[0]!.count).toBe(22);

        await prepare(journal.entries.length - 1);
        await migrate(drizzle(client), { migrationsFolder: folder });
        expect((await client`SELECT count(*)::int AS count FROM drizzle.__drizzle_migrations`)[0]!.count).toBe(journal.entries.length);
        expect(await snapshot()).toEqual(legacy);
        await admin.unsafe(`CREATE ROLE ${runtime} NOLOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT NOBYPASSRLS`);
        await admin.unsafe(`CREATE ROLE ${migrator} NOLOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT NOBYPASSRLS`);
        const [owner] = await client`SELECT current_user AS name`;
        for (const script of ["runtime-grants.sql", "migrator-ownership.sql"])
        {
            const text = (await readFile(new URL(`../../../../deploy/${script}`, import.meta.url), "utf8"))
                .replace(/^--.*$/gm, "").replace(/^BEGIN;|^COMMIT;/gm, "")
                .replaceAll("approval_runtime", runtime).replaceAll("approval_migrator", migrator)
                .replaceAll("ON DATABASE postgres", `ON DATABASE "${name}"`).replaceAll("TO postgres", `TO "${owner!.name}"`);
            for (const statement of text.split(";").filter((value) => value.trim())) await client.unsafe(statement);
        }
        const [privileges] = await client`SELECT
            has_table_privilege(${runtime},'public.assignment_events','SELECT') AS read_events,
            has_table_privilege(${runtime},'public.assignment_events','INSERT') AS append_events,
            has_table_privilege(${runtime},'public.assignment_events','UPDATE') AS rewrite_events,
            has_table_privilege(${runtime},'public.assignment_idempotency_records','INSERT') AS store_reply,
            has_table_privilege(${runtime},'public.assignment_idempotency_records','UPDATE') AS rewrite_reply,
            has_table_privilege(${runtime},'public.reviewer_delegations','DELETE') AS delete_grant,
            has_column_privilege(${runtime},'public.reviewer_delegations','revoked_at','UPDATE') AS revoke_grant,
            has_column_privilege(${runtime},'public.reviewer_delegations','delegate_user_id','UPDATE') AS change_delegate,
            has_column_privilege(${runtime},'public.bulk_decision_batches','results','UPDATE') AS append_results,
            has_column_privilege(${runtime},'public.bulk_decision_batches','actor_id','UPDATE') AS change_actor,
            has_schema_privilege(${runtime},'public','CREATE') AS create_objects,
            has_schema_privilege(${runtime},'drizzle','USAGE') AS journal_access`;
        expect(privileges).toEqual({ read_events: true, append_events: true, rewrite_events: false, store_reply: true, rewrite_reply: false,
            delete_grant: false, revoke_grant: true, change_delegate: false, append_results: true, change_actor: false, create_objects: false, journal_access: false });
        expect(await client`SELECT tablename FROM pg_tables WHERE schemaname='public' AND tablename IN ('assignment_events','assignment_idempotency_records','reviewer_delegations','bulk_decision_batches') AND tableowner=${migrator}`).toHaveLength(4);
        expect(await snapshot()).toEqual(legacy);
    }
    finally
    {
        await client.end();
        await admin.unsafe(`DROP DATABASE IF EXISTS "${name}"`);
        await admin.unsafe(`DROP ROLE IF EXISTS ${runtime}`);
        await admin.unsafe(`DROP ROLE IF EXISTS ${migrator}`);
        await admin.end();
        await rm(folder, { recursive: true, force: true });
    }
}, 30_000);
