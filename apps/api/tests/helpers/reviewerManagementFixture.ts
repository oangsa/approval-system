import { randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import type { CreateRequest, PublishedRequestType, UserRole } from "@workflow/contracts";
import type { Database } from "../../src/Infrastructures/Database/Database";
import { IdentityRepository } from "../../src/Infrastructures/Database/Repositories/IdentityRepository";
import { RequestService } from "../../src/Applications/Requests/RequestService";
import { RequestUnitOfWork } from "../../src/Infrastructures/Database/Repositories/RequestRepository";
import { PasswordHasher } from "../../src/Infrastructures/Security/PasswordHasher";
import { seededDefinition } from "../../src/Infrastructures/Database/seedRequests";
import { approvalPolicyVersions, departmentMemberships, departments, requestTypes, requestTypeVersions, reviewerAssignmentRules, sessionFamilies, userRoles, users } from "../../src/Infrastructures/Database/schema";

export async function managementActor(db: Database["connection"], displayName: string, roles: UserRole[], password?: string)
{
    const id = randomUUID(), familyId = randomUUID();
    const email = `${id}@example.test`;
    displayName = `${displayName} ${id.slice(0, 8)}`;
    await db.insert(users).values({ id, email, displayName, passwordHash: password ? await new PasswordHasher().Hash(password) : "not-for-login" });
    await db.insert(userRoles).values(roles.map((roleCode) => ({ userId: id, roleCode })));
    await db.insert(sessionFamilies).values({ id: familyId, userId: id, authVersion: 0, createdAt: new Date(), expiresAt: new Date(Date.now() + 3_600_000) });
    return { id, email, displayName, actor: (await new IdentityRepository(db).ReadCurrentIdentity(id, familyId))! };
}
export async function managementFixture(db: Database["connection"], options: { twoStage?: boolean; parallel?: boolean; password?: string } = {})
{
    const owner = await managementActor(db, "Owner", ["REQUESTER", "REVIEWER"], options.password);
    const original = await managementActor(db, "Original reviewer", ["REVIEWER"], options.password);
    const delegate = await managementActor(db, "Delegate reviewer", ["REVIEWER"], options.password);
    const replacement = await managementActor(db, "Replacement reviewer", ["REVIEWER"], options.password);
    const admin = await managementActor(db, "Administrator", ["ADMINISTRATOR"], options.password);
    const departmentId = randomUUID(), typeId = randomUUID(), versionId = randomUUID();
    const definition: PublishedRequestType = { ...seededDefinition, id: typeId, versionId, code: `RDB_${typeId}` };
    await db.insert(departments).values({ id: departmentId, code: departmentId, name: `Operations ${departmentId}` });
    await db.insert(departmentMemberships).values({ userId: owner.id, departmentId, isPrimary: true });
    await db.insert(requestTypes).values({ id: typeId, code: definition.code });
    await db.insert(requestTypeVersions).values({ id: versionId, typeId, versionNumber: 1, definition });
    await db.update(requestTypes).set({ publishedVersionId: versionId }).where(eq(requestTypes.id, typeId));
    const stages = [{ stageNumber: 1 as const, reviewerAssignmentKeys: ["management"], slaBusinessMinutes: 480 }, ...(options.twoStage ? [{ stageNumber: 2 as const, reviewerAssignmentKeys: ["management"], slaBusinessMinutes: 480 }] : [])];
    await db.insert(approvalPolicyVersions).values({ id: randomUUID(), typeId, code: randomUUID(), versionNumber: 1, priority: 1, stages });
    await db.insert(reviewerAssignmentRules).values({ id: randomUUID(), assignmentKey: "management", departmentId, reviewerId: original.id, reviewerUserIds: options.parallel ? [original.id, delegate.id] : null });
    const service = new RequestService(new RequestUnitOfWork(db));
    async function draft()
    {
        const content: CreateRequest = { typeId, formDefinitionVersionId: versionId, title: "Confidential routing test", justification: "Private justification", priority: "HIGH", fields: { category: "OPERATIONS" } };
        return service.Mutate(owner.actor, "create", null, content, randomUUID());
    }
    async function submit()
    {
        const value = await draft();
        return service.Mutate(owner.actor, "submit", value.id, { expectedVersion: 0 }, randomUUID());
    }
    return { owner, original, delegate, replacement, admin, service, draft, submit, typeId, versionId };
}
