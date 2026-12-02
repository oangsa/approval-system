import { createHash, randomUUID } from "node:crypto";
import type { AccountSearch, CreateUser, CreateDepartment, IssueAdminGrant, PatchDepartment, PatchUser, RegisterRequest, ReplaceDepartment, ReplaceRoles } from "@workflow/contracts";
import type { IActor } from "../../Domains/Identity/Identity";
import type { IClock, ILoginThrottle, IPasswordHasher } from "../../Domains/Identity/Ports";
import type { IAccountRepository, IAccountUnitOfWork, IRecoverySecrets } from "../../Domains/Accounts/Ports";
import { AccountError, assertAccountChange, assertVersion } from "../../Domains/Accounts/AccountRules";

export class AccountService
{
    constructor(private readonly unit: IAccountUnitOfWork, private readonly passwords: IPasswordHasher, private readonly secrets: IRecoverySecrets, private readonly throttle: ILoginThrottle, private readonly clock: IClock)
    {}
    private Limit(source: string | null, email: string, operation: string)
    {
        const key = `${operation}:${email}`;
        if (!this.throttle.Check(source, key)) throw new AccountError("RATE_LIMITED");
        this.throttle.RecordFailure(source, key);
    }
    private async Admin(repository: IAccountRepository, actor: IActor)
    {
        const current = await repository.CurrentActor(actor);
        if (!current.roles.includes("ADMINISTRATOR")) throw new AccountError("FORBIDDEN");
        return current;
    }
    private async User(repository: IAccountRepository, id: string)
    {
        const user = await repository.User(id);
        if (!user) throw new AccountError("NOT_FOUND");
        return user;
    }
    private Codes()
    {
        return Array.from({ length: 10 }, () => this.secrets.Generate(16));
    }
    public async Register(input: RegisterRequest, source: string | null)
    {
        this.Limit(source, input.email, "register");
        const passwordHash = await this.passwords.Hash(input.password);
        return this.unit.Run(async (repository) =>
        {
            await repository.Serialize();
            if (await repository.UserByEmail(input.email)) throw new AccountError("CONFLICT");
            const id = randomUUID(), codes = this.Codes();
            await repository.CreateUser({ id, email: input.email, displayName: input.displayName, passwordHash, roles: ["REQUESTER"], departmentId: null });
            await repository.ReplaceCodes(id, codes.map((code) => this.secrets.Hash(code)));
            await repository.Audit(id, id, "USER_REGISTERED", ["email", "displayName", "roles", "recoveryCodes"]);
            return { user: (await this.User(repository, id)).summary, recoveryCodes: codes };
        });
    }
    public async Recover(email: string, proof: string, newPassword: string, kind: "code" | "grant", source: string | null)
    {
        this.Limit(source, email, "recover");
        const passwordHash = await this.passwords.Hash(newPassword);
        await this.unit.Run(async (repository) =>
        {
            await repository.Serialize();
            const user = await repository.UserByEmail(email);
            const credential = user ? await repository.Proof(kind, user.account.id, this.secrets.Hash(proof)) : null;
            const now = this.clock.Now();
            if (!user?.account.isActive || !credential || credential.consumedAt || credential.revokedAt || credential.expiresAt && credential.expiresAt <= now) throw new AccountError("RECOVERY_CREDENTIAL_INVALID");
            await repository.Consume(kind, credential.id);
            await repository.SaveUser(user.account.id, { passwordHash });
            await repository.RevokeSessions(user.account.id);
            await repository.Audit(user.account.id, user.account.id, kind === "code" ? "PASSWORD_RECOVERED" : "ASSISTED_PASSWORD_RECOVERED", ["password", "sessions", "recoveryProof"]);
        });
        return { message: "Password updated. Sign in with your new password." };
    }
    public async ChangePassword(actor: IActor, currentPassword: string, newPassword: string)
    {
        this.Limit(null, actor.account.id, "reauth");
        await this.unit.Run(async (repository) =>
        {
            await repository.Serialize();
            const current = await repository.CurrentActor(actor);
            if (!await this.passwords.Verify(currentPassword, current.account.passwordHash)) throw new AccountError("RECOVERY_CREDENTIAL_INVALID");
            await repository.SaveUser(current.account.id, { passwordHash: await this.passwords.Hash(newPassword) });
            await repository.RevokeSessions(current.account.id);
            await repository.Audit(current.account.id, current.account.id, "PASSWORD_CHANGED", ["password", "sessions"]);
        });
        return { message: "Password updated. Sign in again." };
    }
    public RegenerateCodes(actor: IActor, currentPassword: string)
    {
        this.Limit(null, actor.account.id, "reauth");
        return this.unit.Run(async (repository) =>
        {
            await repository.Serialize();
            const current = await repository.CurrentActor(actor);
            if (!await this.passwords.Verify(currentPassword, current.account.passwordHash)) throw new AccountError("RECOVERY_CREDENTIAL_INVALID");
            const codes = this.Codes();
            await repository.ReplaceCodes(current.account.id, codes.map((code) => this.secrets.Hash(code)));
            await repository.Audit(current.account.id, current.account.id, "RECOVERY_CODES_REGENERATED", ["recoveryCodes"]);
            return { recoveryCodes: codes };
        });
    }
    public CreateUser(actor: IActor, input: CreateUser)
    {
        return this.unit.Run(async (repository) =>
        {
            await repository.Serialize();
            const current = await this.Admin(repository, actor);
            if (input.departmentId && !await repository.ActiveDepartment(input.departmentId)) throw new AccountError("VALIDATION_ERROR");
            const id = randomUUID();
            await repository.CreateUser({ id, email: input.email, displayName: input.displayName, passwordHash: await this.passwords.Hash(input.initialPassword), roles: input.roles, departmentId: input.departmentId ?? null });
            await repository.Audit(current.account.id, id, "USER_CREATED", ["email", "displayName", "roles", "department"]);
            return this.User(repository, id);
        });
    }
    public ChangeUser(actor: IActor, id: string, action: "profile" | "roles" | "department", input: PatchUser | ReplaceRoles | ReplaceDepartment)
    {
        return this.unit.Run(async (repository) =>
        {
            await repository.Serialize();
            const current = await this.Admin(repository, actor);
            const target = await this.User(repository, id);
            assertVersion(target.account.version, input.expectedVersion);
            const roles = "roles" in input ? input.roles : [...target.summary.roles];
            const active = "isActive" in input ? input.isActive ?? target.account.isActive : target.account.isActive;
            assertAccountChange(current.account.id, { id, roles: target.summary.roles, isActive: target.account.isActive }, active, roles, await repository.OtherActiveAdmins(id));
            if ("departmentId" in input && input.departmentId && !await repository.ActiveDepartment(input.departmentId)) throw new AccountError("VALIDATION_ERROR");
            if ("roles" in input) await repository.Roles(id, roles);
            if ("departmentId" in input) await repository.DepartmentMembership(id, input.departmentId);
            await repository.SaveUser(id, { ...("displayName" in input ? { displayName: input.displayName } : {}), ...("isActive" in input ? { isActive: input.isActive } : {}) });
            if (action !== "profile" || "isActive" in input && input.isActive !== target.account.isActive) await repository.RevokeSessions(id);
            await repository.Audit(current.account.id, id, `USER_${action.toUpperCase()}_CHANGED`, Object.keys(input).filter((field) => field !== "expectedVersion"));
            return this.User(repository, id);
        });
    }
    public SearchUsers(actor: IActor, query: AccountSearch)
    {
        return this.unit.Run(async (repository) =>
        {
            await repository.Serialize();
            await this.Admin(repository, actor);
            return repository.SearchUsers(query);
        });
    }
    public ReadUser(actor: IActor, id: string)
    {
        return this.unit.Run(async (repository) =>
        {
            await repository.Serialize();
            const current = await repository.CurrentActor(actor);
            if (current.account.id !== id && !current.roles.includes("ADMINISTRATOR")) throw new AccountError("NOT_FOUND");
            return this.User(repository, id);
        });
    }
    public ReadDepartment(actor: IActor, id: string)
    {
        return this.unit.Run(async (repository) =>
        {
            await repository.Serialize();
            const current = await repository.CurrentActor(actor);
            if (current.department?.id !== id && !current.roles.includes("ADMINISTRATOR")) throw new AccountError("NOT_FOUND");
            const department = await repository.Department(id);
            if (!department) throw new AccountError("NOT_FOUND");
            return department;
        });
    }
    public CreateDepartment(actor: IActor, input: CreateDepartment)
    {
        return this.unit.Run(async (repository) =>
        {
            await repository.Serialize();
            const current = await this.Admin(repository, actor);
            const id = randomUUID();
            await repository.CreateDepartment(id, input);
            await repository.Audit(current.account.id, id, "DEPARTMENT_CREATED", ["code", "name", "isActive"]);
            return repository.Department(id);
        });
    }
    public ChangeDepartment(actor: IActor, id: string, input: PatchDepartment)
    {
        return this.unit.Run(async (repository) =>
        {
            await repository.Serialize();
            const current = await this.Admin(repository, actor);
            const department = await repository.Department(id);
            if (!department) throw new AccountError("NOT_FOUND");
            assertVersion(department.version, input.expectedVersion);
            await repository.SaveDepartment(id, input);
            await repository.Audit(current.account.id, id, "DEPARTMENT_CHANGED", Object.keys(input).filter((field) => field !== "expectedVersion"));
            return repository.Department(id);
        });
    }
    public IssueGrant(actor: IActor, id: string, input: IssueAdminGrant, key: string)
    {
        return this.unit.Run(async (repository) =>
        {
            await repository.Serialize();
            const current = await this.Admin(repository, actor);
            const target = await this.User(repository, id);
            const hash = createHash("sha256").update(JSON.stringify([input.verificationAttestation, input.reason, input.expectedVersion])).digest("hex");
            const replay = await repository.GrantReplay(current.account.id, id, key, hash);
            if (replay) return { grantId: replay.grantId, expiresAt: replay.expiresAt.toISOString(), oneTimeCode: null };
            assertVersion(target.account.version, input.expectedVersion);
            if (!target.account.isActive) throw new AccountError("CONFLICT");
            const code = this.secrets.Generate(32), grantId = randomUUID();
            const expiresAt = new Date(this.clock.Now().getTime() + 15 * 60_000);
            await repository.Grant({ id: grantId, userId: id, actorId: current.account.id, key, bodyHash: hash, secretHash: this.secrets.Hash(code), expiresAt });
            await repository.SaveUser(id, {});
            await repository.Audit(current.account.id, id, "RECOVERY_GRANT_ISSUED", ["recoveryGrant", "independentVerificationAttestation"], { grantId, expiresAt: expiresAt.toISOString(), verificationAttestation: input.verificationAttestation, reason: input.reason });
            return { grantId, expiresAt: expiresAt.toISOString(), oneTimeCode: code };
        });
    }
}
