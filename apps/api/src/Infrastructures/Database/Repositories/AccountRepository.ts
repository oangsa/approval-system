import { randomUUID } from "node:crypto";
import { and, asc, desc, eq, isNull, or, sql, type SQL } from "drizzle-orm";
import type { AccountSearch, CreateDepartment, UserRole } from "@workflow/contracts";
import type { IAccountRepository, IAccountUnitOfWork, IManagedUser, IRecoveryVerificationEvidence } from "../../../Domains/Accounts/Ports";
import { AccountError } from "../../../Domains/Accounts/AccountRules";
import type { IActor } from "../../../Domains/Identity/Identity";
import type { Database } from "../Database";
import { accountRecoveryProofs, configurationAuditEvents, departmentMemberships, departments, userRoles, users } from "../schema";
import { IdentityRepository } from "./IdentityRepository";
import { RequestRepository } from "./RequestRepository";

type Connection = Database["connection"];
type Transaction = Parameters<Parameters<Connection["transaction"]>[0]>[0];
const escapeLike = (value: string) => value.replace(/[\\%_]/g, "\\$&");
function pagination(pageNumber: number, pageSize: number, totalCount: number)
{
    const totalPages = Math.ceil(totalCount / pageSize);
    return { currentPage: pageNumber, pageSize, totalCount, totalPages, hasPrevious: pageNumber > 1, hasNext: pageNumber < totalPages };
}
export class AccountRepository implements IAccountRepository
{
    constructor(private readonly db: Transaction)
    {}
    public async Serialize()
    {
        await this.db.execute(sql`select pg_advisory_xact_lock(942016)`);
    }
    public CurrentActor(actor: IActor)
    {
        return new RequestRepository(this.db).CurrentActor(actor);
    }
    public async User(id: string): Promise<IManagedUser | null>
    {
        const account = (await this.db.select().from(users).where(eq(users.id, id)).for("update"))[0];
        if (!account) return null;
        const roles = await this.db.select({ role: userRoles.roleCode }).from(userRoles).where(eq(userRoles.userId, id)).orderBy(asc(userRoles.roleCode));
        const [membership] = await this.db.select({ department: { id: departments.id, code: departments.code, name: departments.name, isActive: departments.isActive } }).from(departmentMemberships).innerJoin(departments, and(eq(departmentMemberships.departmentId, departments.id), eq(departments.isActive, true))).where(and(eq(departmentMemberships.userId, id), eq(departmentMemberships.isActive, true), eq(departmentMemberships.isPrimary, true)));
        return { account, summary: { id, email: account.email, displayName: account.displayName, roles: roles.map((row) => row.role), isActive: account.isActive, department: membership?.department ?? null } };
    }
    public async UserByEmail(email: string)
    {
        const [row] = await this.db.select({ id: users.id }).from(users).where(eq(users.email, email));
        return row ? this.User(row.id) : null;
    }
    public async CreateUser(input: { id: string; email: string; displayName: string; passwordHash: string; roles: UserRole[]; departmentId: string | null })
    {
        await this.db.insert(users).values({ id: input.id, email: input.email, displayName: input.displayName, passwordHash: input.passwordHash });
        await this.Roles(input.id, input.roles);
        await this.DepartmentMembership(input.id, input.departmentId);
    }
    public async SaveUser(id: string, changes: { displayName?: string; isActive?: boolean; passwordHash?: string })
    {
        await this.db.update(users).set({ ...changes, updatedAt: new Date(), version: sql`${users.version} + 1` }).where(eq(users.id, id));
    }
    public async Roles(id: string, roles: UserRole[])
    {
        await this.db.delete(userRoles).where(eq(userRoles.userId, id));
        await this.db.insert(userRoles).values(roles.map((roleCode) => ({ userId: id, roleCode })));
    }
    public async DepartmentMembership(id: string, departmentId: string | null)
    {
        await this.db.update(departmentMemberships).set({ isPrimary: false, isActive: false }).where(eq(departmentMemberships.userId, id));
        if (departmentId) await this.db.insert(departmentMemberships).values({ userId: id, departmentId, isPrimary: true, isActive: true }).onConflictDoUpdate({ target: [departmentMemberships.userId, departmentMemberships.departmentId], set: { isPrimary: true, isActive: true } });
    }
    public async ActiveDepartment(id: string)
    {
        return (await this.db.select({ id: departments.id }).from(departments).where(and(eq(departments.id, id), eq(departments.isActive, true))).for("share")).length === 1;
    }
    public async OtherActiveAdmins(id: string)
    {
        const [row] = await this.db.select({ count: sql<number>`count(*)::int` }).from(users).innerJoin(userRoles, and(eq(userRoles.userId, users.id), eq(userRoles.roleCode, "ADMINISTRATOR"))).where(and(eq(users.isActive, true), sql`${users.id} <> ${id}`));
        return row!.count;
    }
    public async RevokeSessions(id: string)
    {
        const identity = new IdentityRepository(this.db);
        await identity.IncrementAuthVersion(id);
        await identity.RevokeAllFamilies(id, new Date());
    }
    public async ReplaceCodes(id: string, hashes: string[])
    {
        await this.db.update(accountRecoveryProofs).set({ revokedAt: new Date() }).where(and(eq(accountRecoveryProofs.userId, id), eq(accountRecoveryProofs.kind, "code"), isNull(accountRecoveryProofs.revokedAt), isNull(accountRecoveryProofs.consumedAt)));
        await this.db.insert(accountRecoveryProofs).values(hashes.map((secretHash) => ({ id: randomUUID(), userId: id, kind: "code" as const, secretHash })));
    }
    public async Proof(kind: "code" | "grant", userId: string, hash: string)
    {
        return (await this.db.select().from(accountRecoveryProofs).where(and(eq(accountRecoveryProofs.kind, kind), eq(accountRecoveryProofs.userId, userId), eq(accountRecoveryProofs.secretHash, hash))).for("update"))[0] ?? null;
    }
    public async Consume(kind: "code" | "grant", id: string)
    {
        const consumed = await this.db.update(accountRecoveryProofs).set({ consumedAt: new Date() }).where(and(eq(accountRecoveryProofs.id, id), eq(accountRecoveryProofs.kind, kind), isNull(accountRecoveryProofs.consumedAt), isNull(accountRecoveryProofs.revokedAt))).returning({ id: accountRecoveryProofs.id });
        if (!consumed.length) throw new AccountError("RECOVERY_CREDENTIAL_INVALID");
    }
    public async GrantReplay(actorId: string, userId: string, key: string, hash: string)
    {
        const [row] = await this.db.select().from(accountRecoveryProofs).where(and(eq(accountRecoveryProofs.issuerId, actorId), eq(accountRecoveryProofs.userId, userId), eq(accountRecoveryProofs.key, key), eq(accountRecoveryProofs.kind, "grant")));
        if (row && row.bodyHash !== hash) throw new AccountError("IDEMPOTENCY_CONFLICT");
        return row ? { grantId: row.id, expiresAt: row.expiresAt! } : null;
    }
    public async Grant(input: { id: string; userId: string; actorId: string; key: string; bodyHash: string; secretHash: string; expiresAt: Date })
    {
        await this.db.update(accountRecoveryProofs).set({ revokedAt: new Date() }).where(and(eq(accountRecoveryProofs.userId, input.userId), eq(accountRecoveryProofs.kind, "grant"), isNull(accountRecoveryProofs.revokedAt), isNull(accountRecoveryProofs.consumedAt)));
        await this.db.insert(accountRecoveryProofs).values({ id: input.id, userId: input.userId, kind: "grant", issuerId: input.actorId, key: input.key, bodyHash: input.bodyHash, secretHash: input.secretHash, expiresAt: input.expiresAt });
    }
    public async Audit(actorId: string, resourceId: string, action: string, fields: string[], verification?: IRecoveryVerificationEvidence)
    {
        await this.db.insert(configurationAuditEvents).values({ id: randomUUID(), actorId, resourceId, action, before: null, after: { changedFields: fields, ...(verification ? { verification: { grantId: verification.grantId, expiresAt: verification.expiresAt, verificationAttestation: verification.verificationAttestation, reason: verification.reason } } : {}) } });
    }
    public async SearchUsers(query: AccountSearch)
    {
        const conditions: SQL[] = [];
        for (const filter of query.search)
        {
            if (filter.name === "isActive" && typeof filter.value === "boolean") conditions.push(eq(users.isActive, filter.value));
            else if (filter.name === "role" && typeof filter.value === "string") conditions.push(sql`exists(select 1 from user_roles r where r.user_id=${users.id} and r.role_code::text=${filter.value})`);
            else if (filter.name === "departmentId" && typeof filter.value === "string") conditions.push(sql`exists(select 1 from department_memberships m where m.user_id=${users.id} and m.department_id=${filter.value}::uuid and m.is_primary and m.is_active)`);
            else throw new AccountError("VALIDATION_ERROR");
        }
        if (query.searchTerm)
        {
            const value = `%${escapeLike(query.searchTerm.value)}%`;
            conditions.push(or(...query.searchTerm.name.split(",").map((field) => sql`${field === "email" ? users.email : users.displayName} ilike ${value}`))!);
        }
        const predicate = and(...conditions);
        const [count] = await this.db.select({ count: sql<number>`count(*)::int` }).from(users).where(predicate);
        const field = query.orderBy.startsWith("email") ? users.email : query.orderBy.startsWith("createdAt") ? users.createdAt : users.displayName;
        const ids = await this.db.select({ id: users.id }).from(users).where(predicate).orderBy(query.orderBy.endsWith("desc") ? desc(field) : asc(field), asc(users.id)).limit(query.pageSize).offset((query.pageNumber - 1) * query.pageSize);
        const items: IManagedUser[] = [];
        for (const row of ids) items.push((await this.User(row.id))!);
        return { items, pagination: pagination(query.pageNumber, query.pageSize, count!.count) };
    }
    public async Department(id: string)
    {
        return (await this.db.select().from(departments).where(eq(departments.id, id)).for("update"))[0] ?? null;
    }
    public async CreateDepartment(id: string, input: CreateDepartment)
    {
        await this.db.insert(departments).values({ id, ...input });
    }
    public async SaveDepartment(id: string, input: { name?: string; isActive?: boolean })
    {
        await this.db.update(departments).set({ name: input.name, isActive: input.isActive, version: sql`${departments.version} + 1` }).where(eq(departments.id, id));
    }

}
export class AccountUnitOfWork implements IAccountUnitOfWork
{
    constructor(private readonly connection: Connection)
    {}
    public async Run<T>(operation: (repository: IAccountRepository) => Promise<T>)
    {
        try
        {
            return await this.connection.transaction((tx) => operation(new AccountRepository(tx)));
        }
        catch (failure)
        {
            if (failure && typeof failure === "object" && "cause" in failure && failure.cause && typeof failure.cause === "object" && "code" in failure.cause && failure.cause.code === "23505") throw new AccountError("CONFLICT");
            throw failure;
        }
    }
}
