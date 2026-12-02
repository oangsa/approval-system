import type { AccountSearch, UserSummary, DepartmentSummary, UserRole, CreateDepartment, IPageResult } from "@workflow/contracts";
import type { IActor, IAccount } from "../Identity/Identity";
export interface IManagedUser
{
    account: IAccount & { version: number };
    summary: UserSummary;
}
export interface IManagedDepartment extends DepartmentSummary { version: number; }
export interface IRecoveryProof
{
    id: string; userId: string; expiresAt: Date | null; consumedAt: Date | null; revokedAt: Date | null;
}
export interface IRecoveryVerificationEvidence
{
    grantId: string;
    expiresAt: string;
    verificationAttestation: string;
    reason: string;
}
export interface IAccountRepository
{
    Serialize(): Promise<void>;
    CurrentActor(actor: IActor): Promise<IActor>;
    User(id: string): Promise<IManagedUser | null>;
    UserByEmail(email: string): Promise<IManagedUser | null>;
    CreateUser(input: { id: string; email: string; displayName: string; passwordHash: string; roles: UserRole[]; departmentId: string | null }): Promise<void>;
    SaveUser(id: string, changes: { displayName?: string; isActive?: boolean; passwordHash?: string }): Promise<void>;
    Roles(id: string, roles: UserRole[]): Promise<void>;
    DepartmentMembership(id: string, departmentId: string | null): Promise<void>;
    ActiveDepartment(id: string): Promise<boolean>;
    OtherActiveAdmins(id: string): Promise<number>;
    RevokeSessions(id: string): Promise<void>;
    ReplaceCodes(id: string, hashes: string[]): Promise<void>;
    Proof(kind: "code" | "grant", userId: string, hash: string): Promise<IRecoveryProof | null>;
    Consume(kind: "code" | "grant", id: string): Promise<void>;
    GrantReplay(actorId: string, userId: string, key: string, hash: string): Promise<{ grantId: string; expiresAt: Date } | null>;
    Grant(input: { id: string; userId: string; actorId: string; key: string; bodyHash: string; secretHash: string; expiresAt: Date }): Promise<void>;
    Audit(actorId: string, resourceId: string, action: string, fields: string[], verification?: IRecoveryVerificationEvidence): Promise<void>;
    SearchUsers(query: AccountSearch): Promise<IPageResult<IManagedUser>>;
    Department(id: string): Promise<IManagedDepartment | null>;
    CreateDepartment(id: string, input: CreateDepartment): Promise<void>;
    SaveDepartment(id: string, input: { name?: string; isActive?: boolean }): Promise<void>;
}
export interface IAccountUnitOfWork
{
    Run<T>(operation: (repository: IAccountRepository) => Promise<T>): Promise<T>;
}
export interface IRecoverySecrets
{
    Generate(bytes: number): string;
    Hash(value: string): string;
}
