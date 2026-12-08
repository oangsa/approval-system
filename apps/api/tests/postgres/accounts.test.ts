import { randomUUID } from "node:crypto";
import { fileURLToPath } from "node:url";
import { afterAll, beforeAll, expect, test, vi } from "vitest";
import { and, eq, sql } from "drizzle-orm";
import { drizzle } from "drizzle-orm/postgres-js";
import { migrate } from "drizzle-orm/postgres-js/migrator";
import postgres from "postgres";
import { RequestService } from "../../src/Applications/Requests/RequestService";
import { RequestUnitOfWork } from "../../src/Infrastructures/Database/Repositories/RequestRepository";
import { ConfigurationService } from "../../src/Applications/Policies/ConfigurationService";
import { ConfigurationUnitOfWork } from "../../src/Infrastructures/Database/Repositories/ConfigurationRepository";
import { seedRequests, seededTypeId, seededVersionId } from "../../src/Infrastructures/Database/seedRequests";
import { AccountService } from "../../src/Applications/Accounts/AccountService";
import { readEnvironment } from "../../src/Infrastructures/Configuration/environment";
import { Database } from "../../src/Infrastructures/Database/Database";
import { AccountRepository, AccountUnitOfWork } from "../../src/Infrastructures/Database/Repositories/AccountRepository";
import { accountRecoveryProofs, configurationAuditEvents, departmentMemberships, departments, roles, sessionFamilies, users, userRoles } from "../../src/Infrastructures/Database/schema";
import { assertTestDatabaseTarget } from "../../src/Infrastructures/Database/testDatabaseTargetGuard";
import { PasswordHasher } from "../../src/Infrastructures/Security/PasswordHasher";
import { RecoverySecrets } from "../../src/Infrastructures/Security/RecoverySecrets";
import { LoginThrottle } from "../../src/Infrastructures/Security/LoginThrottle";
import { createIdentityComposition, type IIdentityHttpDependencies } from "../../src/Presentations/composition";
import { createApplication } from "../../src/Presentations/createApplication";
import { managementActor } from "../helpers/reviewerManagementFixture";

const name = `workflow_accounts_${randomUUID().replaceAll("-", "")}`;
const guarded = assertTestDatabaseTarget();
const isolated = new URL(guarded); isolated.pathname = "/" + name;
const owner = postgres(guarded, { max: 1 });
const migrator = postgres(isolated.toString(), { max: 1, onnotice: () =>
{} });
const database = new Database(isolated.toString());
const independentDatabase = new Database(isolated.toString());
const clock = { Now: () => new Date() };
const passwords = new PasswordHasher(), secrets = new RecoverySecrets();
const accounts = new AccountService(new AccountUnitOfWork(database.connection), passwords, secrets, new LoginThrottle(clock), clock);
const independent = new AccountService(new AccountUnitOfWork(independentDatabase.connection), passwords, secrets, new LoginThrottle(clock), clock);
const password = "Synthetic-test-password-42!";
let identity: IIdentityHttpDependencies, app: ReturnType<typeof createApplication>;
let firstAdmin: Awaited<ReturnType<typeof managementActor>>, secondAdmin: Awaited<ReturnType<typeof managementActor>>;
beforeAll(async () =>
{
    await owner.unsafe(`CREATE DATABASE "${name}"`);
    await migrate(drizzle(migrator), { migrationsFolder: fileURLToPath(new URL("../../src/Infrastructures/Database/migrations", import.meta.url)) });
    await database.connection.insert(roles).values([{ code: "REQUESTER" }, { code: "REVIEWER" }, { code: "ADMINISTRATOR" }]);
    firstAdmin = await managementActor(database.connection, "Synthetic first administrator", ["ADMINISTRATOR", "REQUESTER"], password);
    secondAdmin = await managementActor(database.connection, "Synthetic second administrator", ["ADMINISTRATOR", "REQUESTER"], password);
    identity = await createIdentityComposition(readEnvironment({ NODE_ENV: "test", DATABASE_URL: isolated.toString(), AUTH_JWT_SECRET: "synthetic-account-test-secret-0123456789abcdef", AUTH_JWT_ISSUER: "account-tests", AUTH_JWT_AUDIENCE: "account-api", AUTH_ALLOWED_ORIGINS: "http://localhost:3000", AUTH_COOKIE_SECURE: "false" }), database);
    app = createApplication(undefined, identity, new RequestService(new RequestUnitOfWork(database.connection)), undefined, undefined, undefined, undefined, undefined, new ConfigurationService(new ConfigurationUnitOfWork(database.connection)));
});
afterAll(async () =>
{
    await database.Close(); await independentDatabase.Close(); await migrator.end();
    await owner.unsafe(`DROP DATABASE IF EXISTS "${name}"`); await owner.end();
});
async function send(path: string, body: unknown, token?: string)
{
    return app.handle(new Request("http://localhost/api/v1" + path, { method: "POST", headers: { Origin: "http://localhost:3000", "Content-Type": "application/json", ...(token ? { Authorization: "Bearer " + token } : {}) }, body: JSON.stringify(body) }));
}
async function register()
{
    const email = `synthetic-${randomUUID()}@example.test`;
    const response = await send("/auth/register", { email, displayName: "Synthetic registrant", password });
    expect(response.status).toBe(201);
    const result = await response.json() as { user: { id: string; email: string; roles: string[]; department: unknown }; recoveryCodes: string[] };
    return { ...result, email };
}
async function login(email: string, value = password)
{
    const response = await send("/auth/login", { email, password: value });
    expect(response.status).toBe(200);
    return (await response.json() as { accessToken: string }).accessToken;
}
test("UM-PG-01 registration has safe identity, hashed one-time codes and duplicate conflict", async () =>
{
    const item = await register();
    expect(item.user.roles).toEqual(["REQUESTER"]); expect(item.user.department).toBeNull();
    expect(item.recoveryCodes.length).toBe(10); expect(new Set(item.recoveryCodes).size).toBe(10);
    const proof = await database.connection.select().from(accountRecoveryProofs).where(eq(accountRecoveryProofs.userId, item.user.id));
    expect(proof).toHaveLength(10);
    expect(proof.every((row) => /^[0-9a-f]{64}$/.test(row.secretHash) && !item.recoveryCodes.includes(row.secretHash))).toBe(true);
    expect((await database.connection.select().from(departmentMemberships).where(eq(departmentMemberships.userId, item.user.id)))).toHaveLength(0);
    const duplicate = await send("/auth/register", { email: item.email.toUpperCase(), displayName: "Duplicate", password });
    expect(duplicate.status).toBe(409);
    const audit = await database.connection.select().from(configurationAuditEvents).where(eq(configurationAuditEvents.resourceId, item.user.id));
    expect(audit).toHaveLength(1);
    const serialized = JSON.stringify(audit);
    expect(item.recoveryCodes.some((code) => serialized.includes(code))).toBe(false);
    expect(serialized.includes(password)).toBe(false);
});
test("UM-CX-01 one successful HTTP recovery consumes one proof and revokes existing credentials", async () =>
{
    const item = await register(), token = await login(item.email);
    const replacement = "Replacement-synthetic-password-43!";
    const responses = await Promise.all([send("/auth/recovery/password", { email: item.email, recoveryCode: item.recoveryCodes[0], newPassword: replacement }), send("/auth/recovery/password", { email: item.email, recoveryCode: item.recoveryCodes[0], newPassword: replacement })]);
    expect(responses.map((response) => response.status).sort()).toEqual([200, 400]);
    const denied = responses.find((response) => response.status === 400)!;
    expect(await denied.json()).toMatchObject({ code: "RECOVERY_CREDENTIAL_INVALID" });
    const me = await app.handle(new Request("http://localhost/api/v1/auth/me", { headers: { Authorization: "Bearer " + token } }));
    expect(me.status).toBe(401);
    await login(item.email, replacement);
    const proof = await database.connection.select().from(accountRecoveryProofs).where(eq(accountRecoveryProofs.userId, item.user.id));
    expect(proof.filter((row) => row.consumedAt)).toHaveLength(1);
    expect(await database.connection.select().from(configurationAuditEvents).where(and(eq(configurationAuditEvents.resourceId, item.user.id), eq(configurationAuditEvents.action, "PASSWORD_RECOVERED")))).toHaveLength(1);
});
test("UM-PG-03 authenticated regeneration replaces the set and password change ends sessions", async () =>
{
    const item = await register(), token = await login(item.email);
    const response = await send("/auth/recovery/codes/regenerate", { currentPassword: password }, token);
    expect(response.status).toBe(200);
    const regenerated = await response.json() as { recoveryCodes: string[] };
    expect(regenerated.recoveryCodes.length).toBe(10);
    const invalid = await send("/auth/recovery/password", { email: item.email, recoveryCode: item.recoveryCodes[0], newPassword: password });
    expect(invalid.status).toBe(400);
    const changed = await send("/auth/password/change", { currentPassword: password, newPassword: "Changed-synthetic-password-44!" }, token);
    expect(changed.status).toBe(200);
    const me = await app.handle(new Request("http://localhost/api/v1/auth/me", { headers: { Authorization: "Bearer " + token } }));
    expect(me.status).toBe(401);
});
test("UM-PG-03 assisted grants replay without a secret, replace outstanding grants and consume once", async () =>
{
    const item = await register();
    const input = { verificationAttestation: "Independent synthetic claimant verification completed", reason: "All synthetic codes were lost", expectedVersion: 0 };
    const key = randomUUID();
    const accepted = await accounts.IssueGrant(firstAdmin.actor, item.user.id, input, key);
    expect(typeof accepted.oneTimeCode === "string").toBe(true);
    const replay = await independent.IssueGrant(firstAdmin.actor, item.user.id, input, key);
    expect(replay.grantId).toBe(accepted.grantId); expect(replay.expiresAt).toBe(accepted.expiresAt); expect(replay.oneTimeCode === null).toBe(true);
    await expect(accounts.IssueGrant(firstAdmin.actor, item.user.id, { ...input, reason: "Changed" }, key)).rejects.toMatchObject({ code: "IDEMPOTENCY_CONFLICT" });
    const replacement = await accounts.IssueGrant(firstAdmin.actor, item.user.id, { ...input, expectedVersion: 1 }, randomUUID());
    const old = await send("/auth/recovery/admin-grants/redeem", { email: item.email, oneTimeCode: accepted.oneTimeCode, newPassword: password });
    expect(old.status).toBe(400);
    const results = await Promise.all([send("/auth/recovery/admin-grants/redeem", { email: item.email, oneTimeCode: replacement.oneTimeCode, newPassword: password }), send("/auth/recovery/admin-grants/redeem", { email: item.email, oneTimeCode: replacement.oneTimeCode, newPassword: password })]);
    expect(results.map((response) => response.status).sort()).toEqual([200, 400]);
    const proofs = await database.connection.select().from(accountRecoveryProofs).where(eq(accountRecoveryProofs.userId, item.user.id));
    expect(proofs.every((row) => row.secretHash !== accepted.oneTimeCode && row.secretHash !== replacement.oneTimeCode)).toBe(true);
    const events = await database.connection.select().from(configurationAuditEvents).where(and(eq(configurationAuditEvents.resourceId, item.user.id), eq(configurationAuditEvents.action, "RECOVERY_GRANT_ISSUED")));
    expect(events).toHaveLength(2);
    const acceptedEvent = events.find((event) => (event.after as { verification?: { grantId?: string } }).verification?.grantId === accepted.grantId)!;
    expect(acceptedEvent.actorId).toBe(firstAdmin.id);
    expect(acceptedEvent.after).toMatchObject({ verification: { grantId: accepted.grantId, expiresAt: accepted.expiresAt, verificationAttestation: input.verificationAttestation, reason: input.reason } });
    expect(acceptedEvent.occurredAt).toBeInstanceOf(Date);
    const audit = JSON.stringify(events);
    expect([password, accepted.oneTimeCode!, replacement.oneTimeCode!, ...item.recoveryCodes].some((secret) => audit.includes(secret))).toBe(false);
});
test("UM-PG-03 expired assisted proof has the same safe HTTP response as unknown proof", async () =>
{
    const item = await register();
    const accepted = await accounts.IssueGrant(firstAdmin.actor, item.user.id, { verificationAttestation: "Synthetic independent check", reason: "Synthetic lost codes", expectedVersion: 0 }, randomUUID());
    const later = { Now: () => new Date(Date.now() + 16 * 60_000) };
    const expiredService = new AccountService(new AccountUnitOfWork(database.connection), passwords, secrets, new LoginThrottle(later), later);
    const expiredApp = createApplication(undefined, { ...identity, accounts: expiredService });
    const expired = await expiredApp.handle(new Request("http://localhost/api/v1/auth/recovery/admin-grants/redeem", { method: "POST", headers: { Origin: "http://localhost:3000", "Content-Type": "application/json" }, body: JSON.stringify({ email: item.email, oneTimeCode: accepted.oneTimeCode, newPassword: password }) }));
    expect(expired.status).toBe(400); expect(await expired.json()).toMatchObject({ code: "RECOVERY_CREDENTIAL_INVALID" });
    const unknown = await send("/auth/recovery/admin-grants/redeem", { email: `unknown-${randomUUID()}@example.test`, oneTimeCode: "Unavailable synthetic proof", newPassword: password });
    expect(unknown.status).toBe(400); expect(await unknown.json()).toMatchObject({ code: "RECOVERY_CREDENTIAL_INVALID" });
});
test("UM-PG-02 password recovery failure rolls proof, password, sessions and audit back before retry", async () =>
{
    const item = await register();
    await login(item.email);
    const before = (await database.connection.select().from(users).where(eq(users.id, item.user.id)))[0]!;
    const original = AccountRepository.prototype.Audit;
    const spy = vi.spyOn(AccountRepository.prototype, "Audit").mockImplementationOnce(async function (this: AccountRepository, ...args)
    {
        await original.apply(this, args); throw new Error("Synthetic transaction interruption");
    });
    try
    {
        await expect(accounts.Recover(item.email, item.recoveryCodes[0]!, password, "code", null)).rejects.toThrow("Synthetic transaction interruption");
    }
    finally
    {
        spy.mockRestore();
    }
    expect((await database.connection.select().from(users).where(eq(users.id, item.user.id)))[0]).toEqual(before);
    expect((await database.connection.select().from(accountRecoveryProofs).where(eq(accountRecoveryProofs.userId, item.user.id))).some((row) => row.consumedAt)).toBe(false);
    expect((await database.connection.select().from(sessionFamilies).where(eq(sessionFamilies.userId, item.user.id))).every((row) => row.revokedAt === null)).toBe(true);
    await accounts.Recover(item.email, item.recoveryCodes[0]!, password, "code", null);
});
test("UM-PG-01 admin ETag editing assigns trusted membership and preserves request history", async () =>
{
    const admin = await login(firstAdmin.email), item = await register(), originalToken = await login(item.email);
    async function resource(method: string, path: string, body?: unknown, token = admin, key = randomUUID())
    {
        return app.handle(new Request("http://localhost/api/v1" + path, { method, headers: { Origin: "http://localhost:3000", Authorization: "Bearer " + token, "Content-Type": "application/json", "Idempotency-Key": key }, ...(body === undefined ? {} : { body: JSON.stringify(body) }) }));
    }
    const created = await resource("POST", "/departments", { code: "SYNTHETIC", name: "Synthetic operations" });
    expect(created.status).toBe(201); expect(created.headers.get("etag")).toBe('"0"');
    const department = await created.json() as { id: string };
    const reviewer = await managementActor(database.connection, "Synthetic assigned reviewer", ["REVIEWER"]);
    await seedRequests(database, [department.id], reviewer.id);
    const draft = await resource("POST", "/requests", { typeId: seededTypeId, formDefinitionVersionId: seededVersionId, title: "Synthetic registration journey", justification: "Departmental submission requires trusted assignment.", priority: "MEDIUM", fields: { category: "OPERATIONS" } }, originalToken);
    expect(draft.status).toBe(201);
    const request = await draft.json() as { id: string; version: number };
    const blocked = await resource("POST", `/requests/${request.id}/submit`, { expectedVersion: request.version }, originalToken);
    expect(blocked.status).toBe(409);
    const read = await resource("GET", `/users/${item.user.id}`);
    expect(read.headers.get("etag")).toBe('"0"');
    const safe = await read.json() as Record<string, unknown>;
    expect(Object.keys(safe).sort()).toEqual(["department", "displayName", "email", "id", "isActive", "roles"]);
    const assigned = await resource("PUT", `/users/${item.user.id}/department`, { departmentId: department.id, expectedVersion: 0 });
    expect(assigned.status).toBe(200); expect(assigned.headers.get("etag")).toBe('"1"');
    expect((await resource("GET", "/auth/me", undefined, originalToken)).status).toBe(401);
    const token = await login(item.email);
    const submitted = await resource("POST", `/requests/${request.id}/submit`, { expectedVersion: request.version }, token);
    expect(submitted.status).toBe(200);
    const before = await submitted.json() as Record<string, unknown>;
    const update = await resource("PATCH", `/departments/${department.id}`, { name: "Renamed synthetic operations", expectedVersion: 0 });
    expect(update.status).toBe(200); expect(update.headers.get("etag")).toBe('"1"');
    expect((await resource("PATCH", `/departments/${department.id}`, { name: "Stale name", expectedVersion: 0 })).status).toBe(409);
    const after = await resource("GET", `/requests/${request.id}`, undefined, token);
    expect(after.status).toBe(200);
    expect(before.department).toMatchObject({ id: department.id, name: "Synthetic operations" });
    expect((await after.json() as Record<string, unknown>).department).toEqual(before.department);
    expect((await resource("GET", `/requests/${request.id}`)).status).toBe(404);
    expect((await resource("PATCH", `/users/${item.user.id}`, { displayName: "Ordinary requester change", expectedVersion: 1 }, token)).status).toBe(403);
    const search = await resource("POST", "/users/search", { searchTerm: { name: "email", value: item.email } });
    expect(search.status).toBe(200); expect(search.headers.has("x-pagination")).toBe(true);
    expect(await search.json()).toHaveLength(1);
    const grantBody = { verificationAttestation: "Independent synthetic verification", reason: "Synthetic recovery handoff", expectedVersion: 1 }, grantKey = randomUUID();
    const issued = await resource("POST", `/admin/users/${item.user.id}/recovery-grants`, grantBody, admin, grantKey);
    expect(issued.status).toBe(201);
    const replayed = await resource("POST", `/admin/users/${item.user.id}/recovery-grants`, grantBody, admin, grantKey);
    expect(replayed.status).toBe(201);
    expect((await replayed.json() as { oneTimeCode: string | null }).oneTimeCode === null).toBe(true);
    for (const [path, method, headers] of [["/users/search", "POST", "authorization,content-type"], [`/users/${item.user.id}/roles`, "PUT", "authorization,content-type"], [`/departments/${department.id}`, "PATCH", "authorization,content-type"], [`/admin/users/${item.user.id}/recovery-grants`, "POST", "authorization,content-type,idempotency-key"]])
    {
        const response = await app.handle(new Request("http://localhost/api/v1" + path, { method: "OPTIONS", headers: { Origin: "http://localhost:3000", "Access-Control-Request-Method": method!, "Access-Control-Request-Headers": headers! } }));
        expect(response.status).toBe(204);
        expect(response.headers.get("Access-Control-Expose-Headers")).toContain("ETag");
    }
});
test("UM-CX-01 concurrent grant issuance persists one grant and displays its secret once", async () =>
{
    const item = await register(), key = randomUUID();
    const input = { verificationAttestation: "Independent synthetic claimant verification", reason: "Synthetic lost-code case", expectedVersion: 0 };
    const responses = await Promise.all([accounts.IssueGrant(firstAdmin.actor, item.user.id, input, key), independent.IssueGrant(firstAdmin.actor, item.user.id, input, key)]);
    expect(responses.filter((response) => response.oneTimeCode !== null).length).toBe(1);
    expect(new Set(responses.map((response) => response.grantId)).size).toBe(1);
    expect(await database.connection.select().from(accountRecoveryProofs).where(and(eq(accountRecoveryProofs.userId, item.user.id), eq(accountRecoveryProofs.kind, "grant")))).toHaveLength(1);
    expect(await database.connection.select().from(configurationAuditEvents).where(and(eq(configurationAuditEvents.resourceId, item.user.id), eq(configurationAuditEvents.action, "RECOVERY_GRANT_ISSUED")))).toHaveLength(1);
});
test("UM-PG-03 ordinary invalid proof attempts are bounded and preserve account state", async () =>
{
    const item = await register();
    const [before] = await database.connection.select().from(users).where(eq(users.id, item.user.id));
    for (let index = 0; index < 5; index++)
    {
        const response = await send("/auth/recovery/password", { email: item.email, recoveryCode: "Unavailable synthetic proof", newPassword: password });
        expect(response.status).toBe(400);
    }
    const limited = await send("/auth/recovery/password", { email: item.email, recoveryCode: "Unavailable synthetic proof", newPassword: password });
    expect(limited.status).toBe(429); expect(limited.headers.get("Retry-After")).toBe("900");
    expect((await database.connection.select().from(users).where(eq(users.id, item.user.id)))[0]).toEqual(before);
    expect((await database.connection.select().from(accountRecoveryProofs).where(eq(accountRecoveryProofs.userId, item.user.id))).some((row) => row.consumedAt !== null)).toBe(false);
});
test("UM-PG-02 administrator role and activation changes revoke sessions without denied side effects", async () =>
{
    const admin = await login(firstAdmin.email), item = await register(), originalToken = await login(item.email);
    async function change(method: string, path: string, body: unknown, token = admin)
    {
        return app.handle(new Request("http://localhost/api/v1" + path, { method, headers: { Origin: "http://localhost:3000", Authorization: "Bearer " + token, "Content-Type": "application/json" }, body: JSON.stringify(body) }));
    }
    const before = (await database.connection.select().from(users).where(eq(users.id, item.user.id)))[0]!;
    const auditsBefore = await database.connection.select().from(configurationAuditEvents).where(eq(configurationAuditEvents.resourceId, item.user.id));
    const denied = await change("PUT", `/users/${item.user.id}/roles`, { roles: ["REQUESTER"], expectedVersion: 0 }, originalToken);
    expect(denied.status).toBe(403);
    expect((await database.connection.select().from(users).where(eq(users.id, item.user.id)))[0]).toEqual(before);
    expect(await database.connection.select().from(configurationAuditEvents).where(eq(configurationAuditEvents.resourceId, item.user.id))).toEqual(auditsBefore);
    expect((await database.connection.select().from(userRoles).where(eq(userRoles.userId, item.user.id))).map((row) => row.roleCode)).toEqual(["REQUESTER"]);
    const roles = await change("PUT", `/users/${item.user.id}/roles`, { roles: ["REQUESTER", "REVIEWER"], expectedVersion: 0 });
    expect(roles.status).toBe(200); expect(roles.headers.get("etag")).toBe('"1"');
    const me = (token: string) => app.handle(new Request("http://localhost/api/v1/auth/me", { headers: { Authorization: "Bearer " + token } }));
    expect((await me(originalToken)).status).toBe(401);
    const nextToken = await login(item.email);
    expect((await change("PATCH", `/users/${item.user.id}`, { isActive: false, expectedVersion: 1 })).status).toBe(200);
    expect((await me(nextToken)).status).toBe(401);
    expect((await send("/auth/login", { email: item.email, password })).status).toBe(401);
    expect((await change("PATCH", `/users/${item.user.id}`, { isActive: true, expectedVersion: 2 })).status).toBe(200);
    expect((await me(nextToken)).status).toBe(401);
    expect((await me(await login(item.email))).status).toBe(200);
    const events = await database.connection.select().from(configurationAuditEvents).where(eq(configurationAuditEvents.resourceId, item.user.id));
    expect(events.filter((row) => row.action === "USER_ROLES_CHANGED")).toHaveLength(1);
    expect(events.filter((row) => row.action === "USER_PROFILE_CHANGED")).toHaveLength(2);
});
async function adminResource(method: string, path: string, body?: unknown, actor = firstAdmin.actor)
{
    const token = await identity.login.Execute(actor.account.email, password, null);
    return app.handle(new Request("http://localhost/api/v1" + path, { method, headers: { Origin: "http://localhost:3000", Authorization: "Bearer " + token.accessToken, "Content-Type": "application/json" }, ...(body === undefined ? {} : { body: JSON.stringify(body) }) }));
}
test("B01 grant audit failure rolls back issuance and version before an identical retry", async () =>
{
    const item = await register(), key = randomUUID();
    const input = { verificationAttestation: "Synthetic off-system verification evidence", reason: "Synthetic lost code case", expectedVersion: 0 };
    const original = AccountRepository.prototype.Audit;
    const spy = vi.spyOn(AccountRepository.prototype, "Audit").mockImplementationOnce(async function (this: AccountRepository, ...args)
    {
        await original.apply(this, args); throw new Error("Synthetic grant audit interruption");
    });
    try
    {
        await expect(accounts.IssueGrant(firstAdmin.actor, item.user.id, input, key)).rejects.toThrow("Synthetic grant audit interruption");
    }
    finally
    {
        spy.mockRestore();
    }
    expect((await database.connection.select().from(users).where(eq(users.id, item.user.id)))[0]!.version).toBe(0);
    expect(await database.connection.select().from(accountRecoveryProofs).where(and(eq(accountRecoveryProofs.userId, item.user.id), eq(accountRecoveryProofs.kind, "grant")))).toHaveLength(0);
    expect(await database.connection.select().from(configurationAuditEvents).where(and(eq(configurationAuditEvents.resourceId, item.user.id), eq(configurationAuditEvents.action, "RECOVERY_GRANT_ISSUED")))).toHaveLength(0);
    const accepted = await accounts.IssueGrant(firstAdmin.actor, item.user.id, input, key);
    const replay = await accounts.IssueGrant(firstAdmin.actor, item.user.id, input, key);
    expect(replay.grantId).toBe(accepted.grantId); expect(replay.oneTimeCode === null).toBe(true);
});
test("B02 duplicate department creation and rename return conflict without changing IDs or versions", async () =>
{
    const name = `Synthetic unique department ${randomUUID()}`;
    const created = await adminResource("POST", "/departments", { code: randomUUID(), name });
    expect(created.status).toBe(201);
    const first = await created.json() as { id: string };
    const duplicate = await adminResource("POST", "/departments", { code: randomUUID(), name });
    expect(duplicate.status).toBe(409); expect(await duplicate.json()).toMatchObject({ code: "CONFLICT" });
    const other = await accounts.CreateDepartment(firstAdmin.actor, { code: randomUUID(), name: `${name} other` });
    const renamed = await adminResource("PATCH", `/departments/${other!.id}`, { name, expectedVersion: 0 });
    expect(renamed.status).toBe(409); expect(await renamed.json()).toMatchObject({ code: "CONFLICT" });
    expect(await accounts.ReadDepartment(firstAdmin.actor, other!.id)).toMatchObject({ id: other!.id, name: `${name} other`, version: 0 });
    expect(await accounts.ReadDepartment(firstAdmin.actor, first.id)).toMatchObject({ id: first.id, name, version: 0 });
});
test("B02 concurrent department creations accept exactly one name and audit", async () =>
{
    const name = `Synthetic concurrent creation ${randomUUID()}`;
    const responses = await Promise.all([adminResource("POST", "/departments", { code: randomUUID(), name }), adminResource("POST", "/departments", { code: randomUUID(), name })]);
    expect(responses.map((response) => response.status).sort()).toEqual([201, 409]);
    const rows = await database.connection.select().from(departments).where(eq(departments.name, name));
    expect(rows).toHaveLength(1); expect(rows[0]!.version).toBe(0);
    expect(await database.connection.select().from(configurationAuditEvents).where(and(eq(configurationAuditEvents.resourceId, rows[0]!.id), eq(configurationAuditEvents.action, "DEPARTMENT_CREATED")))).toHaveLength(1);
});
test("B02 concurrent department renames accept one winner with one version and audit change", async () =>
{
    const name = `Synthetic concurrent rename ${randomUUID()}`;
    const targets = await Promise.all([accounts.CreateDepartment(firstAdmin.actor, { code: randomUUID(), name: `${name} first` }), accounts.CreateDepartment(firstAdmin.actor, { code: randomUUID(), name: `${name} second` })]);
    const responses = await Promise.all(targets.map((target) => adminResource("PATCH", `/departments/${target!.id}`, { name, expectedVersion: 0 })));
    expect(responses.map((response) => response.status).sort()).toEqual([200, 409]);
    const rows = await Promise.all(targets.map((target) => accounts.ReadDepartment(firstAdmin.actor, target!.id)));
    expect(rows.filter((row) => row.name === name)).toHaveLength(1);
    expect(rows.map((row) => row.version).sort()).toEqual([0, 1]);
    for (let index = 0; index < rows.length; index++)
    {
        expect(rows[index]!.id).toBe(targets[index]!.id);
        if (!rows[index]!.version) expect(rows[index]!.name).toBe(targets[index]!.name);
    }
    const audits = await database.connection.select().from(configurationAuditEvents).where(eq(configurationAuditEvents.action, "DEPARTMENT_CHANGED"));
    expect(audits.filter((audit) => targets.some((target) => target!.id === audit.resourceId))).toHaveLength(1);
});
test("B03 user resource reads require Admin while auth/me and current-department reads remain permitted", async () =>
{
    const item = await register(), token = await login(item.email);
    const resource = (path: string, access = token) => app.handle(new Request("http://localhost/api/v1" + path, { headers: { Authorization: "Bearer " + access } }));
    expect((await resource(`/users/${item.user.id}`)).status).toBe(403);
    expect((await resource(`/users/${firstAdmin.id}`)).status).toBe(403);
    expect((await resource("/auth/me")).status).toBe(200);
    expect((await adminResource("GET", `/users/${item.user.id}`)).status).toBe(200);
    const department = await accounts.CreateDepartment(firstAdmin.actor, { code: randomUUID(), name: `Synthetic member department ${randomUUID()}` });
    await accounts.ChangeUser(firstAdmin.actor, item.user.id, "department", { departmentId: department!.id, expectedVersion: 0 });
    const assigned = await login(item.email);
    expect((await resource(`/departments/${department!.id}`, assigned)).status).toBe(200);
    expect((await resource(`/users/${item.user.id}`, assigned)).status).toBe(403);
});
test("B05 admin creation returns resource Location with unchanged DTOs and ETags", async () =>
{
    const user = await adminResource("POST", "/users", { email: `location-${randomUUID()}@example.test`, displayName: "Synthetic Location user", initialPassword: password });
    expect(user.status).toBe(201); expect(user.headers.get("ETag")).toBe('"0"');
    const dto = await user.json() as { id: string };
    expect(Object.keys(dto).sort()).toEqual(["department", "displayName", "email", "id", "isActive", "roles"]);
    expect(user.headers.get("Location")).toBe(`/api/v1/users/${dto.id}`);
    expect(await (await adminResource("GET", `/users/${dto.id}`)).json()).toEqual(dto);
    const created = await adminResource("POST", "/departments", { code: randomUUID(), name: `Synthetic Location department ${randomUUID()}` });
    expect(created.status).toBe(201); expect(created.headers.get("ETag")).toBe('"0"');
    const department = await created.json() as { id: string };
    expect(Object.keys(department).sort()).toEqual(["code", "id", "isActive", "name"]);
    expect(created.headers.get("Location")).toBe(`/api/v1/departments/${department.id}`);
    expect(await (await adminResource("GET", `/departments/${department.id}`)).json()).toEqual(department);
});
test("B06 account text fields combine with OR, filters with AND, and pagination counts distinct users", async () =>
{
    const marker = `text-${randomUUID()}`;
    const department = await accounts.CreateDepartment(firstAdmin.actor, { code: randomUUID(), name: `Synthetic text department ${randomUUID()}` });
    const otherDepartment = await accounts.CreateDepartment(firstAdmin.actor, { code: randomUUID(), name: `Synthetic other text department ${randomUUID()}` });
    const create = (emailMatches: boolean, nameMatches: boolean, role: "REQUESTER" | "REVIEWER" = "REQUESTER", departmentId = department!.id) => accounts.CreateUser(firstAdmin.actor, { email: `${emailMatches ? marker : "unmatched"}-${randomUUID()}@example.test`, displayName: `${nameMatches ? marker : "unmatched"} ${randomUUID()}`, initialPassword: password, roles: [role], departmentId });
    const emailOnly = await create(true, false), nameOnly = await create(false, true), both = await create(true, true);
    const inactive = await create(true, true), reviewer = await create(true, true, "REVIEWER"), other = await create(true, true, "REQUESTER", otherDepartment!.id);
    await accounts.ChangeUser(firstAdmin.actor, inactive.summary.id, "profile", { isActive: false, expectedVersion: 0 });
    const filters = [{ name: "isActive", condition: "EQUAL", value: true }, { name: "role", condition: "EQUAL", value: "REQUESTER" }, { name: "departmentId", condition: "EQUAL", value: department!.id }];
    async function search(name: string, pageNumber = 1, pageSize = 100)
    {
        const response = await adminResource("POST", "/users/search", { search: filters, searchTerm: { name, value: marker }, pageNumber, pageSize, orderBy: "email asc" });
        expect(response.status).toBe(200);
        return { items: await response.json() as { id: string }[], pagination: JSON.parse(response.headers.get("X-Pagination")!) as { totalCount: number; totalPages: number; currentPage: number } };
    }
    expect((await search("email")).items.map((item) => item.id).sort()).toEqual([emailOnly.summary.id, both.summary.id].sort());
    expect((await search("displayName")).items.map((item) => item.id).sort()).toEqual([nameOnly.summary.id, both.summary.id].sort());
    const combined = await search("email,displayName");
    expect(combined.items.map((item) => item.id).sort()).toEqual([emailOnly.summary.id, nameOnly.summary.id, both.summary.id].sort());
    expect(combined.pagination.totalCount).toBe(3);
    expect((await search("displayName,email")).items).toEqual(combined.items);
    const pages = await Promise.all([search("email,displayName", 1, 1), search("email,displayName", 2, 1), search("email,displayName", 3, 1)]);
    expect(pages.flatMap((page) => page.items)).toEqual(combined.items);
    for (const page of pages) expect(page.pagination).toMatchObject({ totalCount: 3, totalPages: 3 });
    expect(new Set(pages.flatMap((page) => page.items.map((item) => item.id))).size).toBe(3);
    expect([inactive.summary.id, reviewer.summary.id, other.summary.id].some((id) => combined.items.some((item) => item.id === id))).toBe(false);
});
test("UM-CX-01 concurrent self-demotions preserve one active administrator", async () =>
{
    const outcomes = await Promise.allSettled([
        accounts.ChangeUser(firstAdmin.actor, firstAdmin.id, "roles", { roles: ["REQUESTER"], expectedVersion: 0 }),
        independent.ChangeUser(secondAdmin.actor, secondAdmin.id, "roles", { roles: ["REQUESTER"], expectedVersion: 0 }),
    ]);
    expect(outcomes.filter((result) => result.status === "fulfilled")).toHaveLength(1);
    expect(outcomes.find((result) => result.status === "rejected")).toMatchObject({ reason: { code: "CONFLICT" } });
    const count = await database.connection.execute<{ count: number }>(sql`select count(*)::int as count from users u join user_roles r on r.user_id=u.id where u.is_active and r.role_code='ADMINISTRATOR'`);
    expect(count[0]!.count).toBe(1);
});
