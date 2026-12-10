import { randomUUID } from "node:crypto";
import { afterAll, expect, test, vi } from "vitest";
import { eq } from "drizzle-orm";
import { reportSearchSchema } from "@workflow/contracts";
import { Authenticate } from "../../src/Applications/Identity/Authenticate";
import { GetCurrentUser } from "../../src/Applications/Identity/GetCurrentUser";
import { Login } from "../../src/Applications/Identity/Login";
import { Logout } from "../../src/Applications/Identity/Logout";
import { LogoutAll } from "../../src/Applications/Identity/LogoutAll";
import { RefreshSession } from "../../src/Applications/Identity/RefreshSession";
import { ReportingService } from "../../src/Applications/Reporting/ReportingService";
import { DecisionService } from "../../src/Applications/Approvals/DecisionService";
import { DecisionUnitOfWork } from "../../src/Infrastructures/Database/Repositories/DecisionRepository";
import { IdentityRepository, IdentityUnitOfWork } from "../../src/Infrastructures/Database/Repositories/IdentityRepository";
import { ReportingRepository, ReportingUnitOfWork } from "../../src/Infrastructures/Database/Repositories/ReportingRepository";
import { ReportPdfRenderer } from "../../src/Infrastructures/Reporting/ReportPdfRenderer";
import { LoginThrottle } from "../../src/Infrastructures/Security/LoginThrottle";
import { PasswordHasher } from "../../src/Infrastructures/Security/PasswordHasher";
import { RefreshTokenProvider } from "../../src/Infrastructures/Security/RefreshTokenProvider";
import { TokenProvider } from "../../src/Infrastructures/Security/TokenProvider";
import {
    attachments,
    departments,
    requestAuditEvents,
    requestComments,
    requestOutboxEvents,
    requestRevisions,
    requestTypes,
    requestTypeVersions,
    requests,
    sessionFamilies,
    users,
} from "../../src/Infrastructures/Database/schema";
import { seededDefinition } from "../../src/Infrastructures/Database/seedRequests";
import { createApplication } from "../../src/Presentations/createApplication";
import type { IIdentityHttpDependencies } from "../../src/Presentations/composition";
import { expectHttpError } from "../helpers/identityHttp";
import { extractPdfText } from "../helpers/pdfText";
import { approvalReportingFixture, reportingFixture } from "../helpers/reportingFixtures";
import { createTestDatabase } from "../helpers/testDatabase";

const database = createTestDatabase();
const db = database.connection;
const renderer = new ReportPdfRenderer();
const service = new ReportingService(new ReportingUnitOfWork(db), () => new Date(), renderer);

afterAll(async () => database.Close());

function assertValidPdfEnvelope(bytes: Uint8Array): void
{
    expect(new TextDecoder().decode(bytes.slice(0, 5))).toBe("%PDF-");
    expect(new TextDecoder().decode(bytes.slice(-16)).trimEnd().endsWith("%%EOF")).toBe(true);
}

test("FT-050-A requester exports only own authorized aggregate rows matching JSON search", async () =>
{
    const fixture = await reportingFixture(db);
    await db.insert(requests).values({
        id: randomUUID(),
        requesterId: fixture.foreignId,
        typeId: fixture.typeId,
        departmentId: fixture.departmentId,
        title: "Foreign extra request",
        justification: "Foreign private justification",
        priority: "MEDIUM",
        status: "APPROVED",
    });

    const owner = await fixture.actor(fixture.ownerId, ["REQUESTER"]);
    const query = reportSearchSchema.parse({ dimension: "STATUS", pageSize: 20, orderBy: "key asc" });
    const jsonResult = await service.Search(owner, query);
    const pdfBytes = await service.ExportPdf(owner, query);
    assertValidPdfEnvelope(pdfBytes);

    const parsed = await extractPdfText(pdfBytes);
    expect(jsonResult.items).toHaveLength(6);
    expect(jsonResult.pagination.totalCount).toBe(6);
    for (const row of jsonResult.items)
    {
        expect(row.count).toBe(1);
        expect(parsed.fullText).toContain(`${row.label} ${row.count}`);
    }
    expect(parsed.fullText).toContain("Groups on page: 6");
    expect(parsed.fullText).toContain("Total on page: 6");
    expect(parsed.fullText).toContain("Page 1 of 1 (page size 20, 6 total groups)");
    expect(parsed.fullText).not.toContain("Foreign extra request");
});

test("FT-050-B reviewer exports only permitted active actionable scope", async () =>
{
    const fixture = await approvalReportingFixture(db);
    const activeSubmitted = await fixture.submit();
    const decidedSubmitted = await fixture.submit();
    const decisions = new DecisionService(new DecisionUnitOfWork(db));
    await decisions.Decide(fixture.reviewer, decidedSubmitted.currentApprovers[0]!.slotId, { decision: "APPROVE", expectedVersion: 0 }, randomUUID());

    const foreignId = randomUUID();
    await db.insert(users).values({ id: foreignId, email: `${foreignId}@example.test`, displayName: foreignId, passwordHash: "not-for-login" });
    await db.insert(requests).values({
        id: randomUUID(),
        requesterId: foreignId,
        typeId: fixture.typeId,
        departmentId: fixture.departmentId,
        title: "Unassigned pending request",
        justification: "Private",
        priority: "HIGH",
        status: "PENDING",
    });

    const query = reportSearchSchema.parse({ dimension: "STATUS" });
    const jsonResult = await service.Search(fixture.reviewer, query);
    const pdfBytes = await service.ExportPdf(fixture.reviewer, query);
    assertValidPdfEnvelope(pdfBytes);

    expect(activeSubmitted.status).toBe("PENDING");
    expect(jsonResult.items).toEqual([{ dimension: "STATUS", key: "PENDING", label: "PENDING", count: 1 }]);
    const parsed = await extractPdfText(pdfBytes);
    expect(parsed.fullText).toContain("PENDING 1");
    expect(parsed.fullText).toContain("Groups on page: 1");
    expect(parsed.fullText).toContain("Total on page: 1");
    expect(parsed.fullText).not.toContain("APPROVED");
});

test("FT-050-C administrator exports organizational aggregates only without leaking confidential payloads (BR-054)", async () =>
{
    const fixture = await reportingFixture(db);
    const admin = await fixture.actor(fixture.ownerId, ["ADMINISTRATOR"]);

    const sentinelRequesterId = randomUUID();
    const sentinelEmail = `secret-requester-gamma-${sentinelRequesterId}@example.test`;
    const sentinelTitle = "CONFIDENTIAL_TITLE_ALPHA_991";
    const sentinelJustification = "SECRET_JUSTIFICATION_BETA_992";
    const sentinelComment = "PRIVATE_COMMENT_DELTA_994";
    const sentinelAttachment = "confidential-invoice-epsilon-995.pdf";
    const sentinelStorageKey = `private/sentinel-key-${sentinelRequesterId}.pdf`;

    const versionId = randomUUID();
    const sentinelTypeId = randomUUID();
    const definition = { ...seededDefinition, id: sentinelTypeId, versionId, code: `SENTINEL_${sentinelTypeId}` };
    await db.insert(users).values({
        id: sentinelRequesterId,
        email: sentinelEmail,
        displayName: "Secret Display Name 993",
        passwordHash: "not-for-login",
    });
    await db.insert(requestTypes).values({ id: sentinelTypeId, code: definition.code });
    await db.insert(requestTypeVersions).values({ id: versionId, typeId: sentinelTypeId, versionNumber: 1, definition });
    await db.update(requestTypes).set({ publishedVersionId: versionId }).where(eq(requestTypes.id, sentinelTypeId));

    const requestId = randomUUID();
    const revisionId = randomUUID();
    await db.insert(requests).values({
        id: requestId,
        requesterId: sentinelRequesterId,
        typeId: sentinelTypeId,
        departmentId: fixture.departmentId,
        title: sentinelTitle,
        justification: sentinelJustification,
        priority: "URGENT",
        status: "PENDING",
    });
    await db.insert(requestRevisions).values({
        id: revisionId,
        requestId,
        typeId: sentinelTypeId,
        formDefinitionVersionId: versionId,
        revisionNumber: 1,
        fields: { category: "SECRET_FIELD_VALUE_996" },
    });
    await db.insert(requestComments).values({
        id: randomUUID(),
        requestId,
        authorId: sentinelRequesterId,
        body: sentinelComment,
    });
    await db.insert(attachments).values({
        id: randomUUID(),
        requestId,
        revisionId,
        uploadedBy: sentinelRequesterId,
        fileName: sentinelAttachment,
        mediaType: "application/pdf",
        sizeBytes: 1024,
        storageKey: sentinelStorageKey,
        sha256: "a".repeat(64),
    });

    const query = reportSearchSchema.parse({ dimension: "STATUS" });
    const jsonResult = await service.Search(admin, query);
    const pdfBytes = await service.ExportPdf(admin, query);
    assertValidPdfEnvelope(pdfBytes);

    const parsed = await extractPdfText(pdfBytes);
    const expectedTotalOnPage = jsonResult.items.reduce((sum, row) => sum + row.count, 0);
    expect(parsed.fullText).toContain(`Groups on page: ${jsonResult.items.length}`);
    expect(parsed.fullText).toContain(`Total on page: ${expectedTotalOnPage}`);

    for (const forbidden of [
        sentinelTitle,
        sentinelJustification,
        sentinelEmail,
        "Secret Display Name 993",
        sentinelComment,
        sentinelAttachment,
        sentinelStorageKey,
        "SECRET_FIELD_VALUE_996",
    ])
    {
        expect(parsed.fullText).not.toContain(forbidden);
    }
});

test("FT-050-D dimension, date, status, type and department filters match JSON report", async () =>
{
    const fixture = await reportingFixture(db);
    const actor = await fixture.actor(fixture.ownerId, ["REQUESTER"]);

    const queries = [
        reportSearchSchema.parse({ dimension: "STATUS", search: [{ name: "status", condition: "NOTEQUAL", value: "DRAFT" }] }),
        reportSearchSchema.parse({ dimension: "OUTCOME" }),
        reportSearchSchema.parse({ dimension: "TYPE", search: [{ name: "typeId", condition: "EQUAL", value: fixture.typeId }] }),
        reportSearchSchema.parse({ dimension: "DEPARTMENT", search: [{ name: "departmentId", condition: "ISNULL" }] }),
        reportSearchSchema.parse({
            dimension: "DEPARTMENT",
            search: [
                { name: "departmentId", condition: "EQUAL", value: fixture.departmentId },
                { name: "createdAt", condition: "GREATEROREQUAL", value: "2025-12-31T17:00:00.000Z" },
                { name: "createdAt", condition: "LESSER", value: "2026-01-01T17:00:00.000Z" },
            ],
        }),
    ];

    for (const query of queries)
    {
        const jsonResult = await service.Search(actor, query);
        const pdfBytes = await service.ExportPdf(actor, query);
        assertValidPdfEnvelope(pdfBytes);

        const parsed = await extractPdfText(pdfBytes);
        expect(parsed.fullText).toContain(`Dimension: ${query.dimension}`);
        const totalOnPage = jsonResult.items.reduce((sum, row) => sum + row.count, 0);
        expect(parsed.fullText).toContain(`Groups on page: ${jsonResult.items.length}`);
        expect(parsed.fullText).toContain(`Total on page: ${totalOnPage}`);
        for (const row of jsonResult.items)
        {
            expect(parsed.fullText).toContain(row.label);
            expect(parsed.fullText).toContain(String(row.count));
        }
        if (query.search.some((filter) => filter.name === "createdAt"))
        {
            expect(parsed.fullText).toContain("2026-01-01 00:00:00 ICT (Asia/Bangkok)");
            expect(parsed.fullText).toContain("2026-01-02 00:00:00 ICT (Asia/Bangkok)");
        }
    }
});

test("FT-050-E sort and pagination export the exact requested page in order", async () =>
{
    const fixture = await reportingFixture(db);
    const actor = await fixture.actor(fixture.ownerId, ["REQUESTER"]);
    const createdTypeIds: string[] = [];

    for (let index = 1; index <= 7; index++)
    {
        const typeId = randomUUID();
        createdTypeIds.push(typeId);
        await db.insert(requestTypes).values({ id: typeId, code: `SORT-TYPE-${String(index).padStart(2, "0")}-${typeId.slice(0, 6)}` });
        await db.insert(requests).values(
            Array.from({ length: index }, (_, itemIndex) => ({
                id: randomUUID(),
                requesterId: fixture.ownerId,
                typeId,
                title: `Sort item ${index}-${itemIndex}`,
                justification: "Private",
                priority: "LOW" as const,
                status: "DRAFT" as const,
            })),
        );
    }

    const query = reportSearchSchema.parse({
        dimension: "TYPE",
        pageNumber: 2,
        pageSize: 3,
        orderBy: "count desc",
        searchTerm: { name: "label", value: "SORT-TYPE-" },
    });

    const jsonResult = await service.Search(actor, query);
    const pdfBytes = await service.ExportPdf(actor, query);
    assertValidPdfEnvelope(pdfBytes);

    expect(jsonResult.items).toHaveLength(3);
    expect(jsonResult.items.map((row) => row.count)).toEqual([4, 3, 2]);
    expect(jsonResult.pagination).toMatchObject({ currentPage: 2, pageSize: 3, totalPages: 3, totalCount: 7 });

    const parsed = await extractPdfText(pdfBytes);
    expect(parsed.fullText).toContain("Page 2 of 3 (page size 3, 7 total groups)");
    expect(parsed.fullText).toContain("Groups on page: 3");
    expect(parsed.fullText).toContain("Total on page: 9");

    const positions = jsonResult.items.map((row) => parsed.fullText.indexOf(row.label));
    expect(positions.every((pos) => pos >= 0)).toBe(true);
    expect(positions[0]!).toBeLessThan(positions[1]!);
    expect(positions[1]!).toBeLessThan(positions[2]!);
    expect(parsed.fullText).not.toContain("SORT-TYPE-07-");
    expect(parsed.fullText).not.toContain("SORT-TYPE-01-");
});

test("FT-050-F empty result returns valid PDF with zero-match message", async () =>
{
    const fixture = await reportingFixture(db);
    const actor = await fixture.actor(fixture.ownerId, ["REQUESTER"]);

    const query = reportSearchSchema.parse({
        dimension: "DEPARTMENT",
        searchTerm: { name: "label", value: "NON_EXISTENT_GROUP_999" },
    });
    const jsonResult = await service.Search(actor, query);
    expect(jsonResult.items).toEqual([]);

    const pdfBytes = await service.ExportPdf(actor, query);
    assertValidPdfEnvelope(pdfBytes);
    const parsed = await extractPdfText(pdfBytes);
    expect(parsed.numPages).toBe(1);
    expect(parsed.fullText).toContain("No groups match the current scope and filters.");
    expect(parsed.fullText).toContain("Groups on page: 0");
    expect(parsed.fullText).toContain("Total on page: 0");
});

test("SEC-10-A foreign department filter manipulation cannot widen requester or reviewer scope", async () =>
{
    const fixture = await reportingFixture(db);
    const approvalFixture = await approvalReportingFixture(db);
    await approvalFixture.submit();

    const foreignDepartmentId = randomUUID();
    const foreignDepartmentName = `Foreign Secret Dept ${foreignDepartmentId}`;
    await db.insert(departments).values({ id: foreignDepartmentId, code: foreignDepartmentId, name: foreignDepartmentName });
    await db.insert(requests).values({
        id: randomUUID(),
        requesterId: fixture.foreignId,
        typeId: fixture.typeId,
        departmentId: foreignDepartmentId,
        title: "Foreign dept request",
        justification: "Private",
        priority: "HIGH",
        status: "PENDING",
    });

    const query = reportSearchSchema.parse({
        dimension: "DEPARTMENT",
        search: [{ name: "departmentId", condition: "EQUAL", value: foreignDepartmentId }],
    });

    const requesterActor = await fixture.actor(fixture.ownerId, ["REQUESTER"]);
    for (const actor of [requesterActor, approvalFixture.reviewer])
    {
        const jsonResult = await service.Search(actor, query);
        expect(jsonResult.items).toEqual([]);
        const pdfBytes = await service.ExportPdf(actor, query);
        assertValidPdfEnvelope(pdfBytes);
        const parsed = await extractPdfText(pdfBytes);
        expect(parsed.fullText).toContain("No groups match the current scope and filters.");
        expect(parsed.fullText).toContain("Total on page: 0");
        expect(parsed.fullText).not.toContain(foreignDepartmentName);
    }
});

test("SEC-10-B revoked or disabled identity before PDF request is denied with 401", async () =>
{
    const fixture = await reportingFixture(db);
    const clock = { Now: () => new Date() };
    const identityRepo = new IdentityRepository(db);
    const identityUnit = new IdentityUnitOfWork(db);
    const passwords = new PasswordHasher();
    const tokens = new TokenProvider("test-only-secret-32-bytes-long!!", clock, "workflow-api", "workflow-web");
    const refreshTokens = new RefreshTokenProvider();
    const identityDependencies: IIdentityHttpDependencies = {
        login: new Login(identityRepo, identityUnit, passwords, tokens, refreshTokens, new LoginThrottle(clock), clock, "dummy"),
        refresh: new RefreshSession(identityRepo, identityUnit, tokens, refreshTokens, clock),
        authenticate: new Authenticate(tokens, identityRepo, clock),
        getCurrentUser: new GetCurrentUser(),
        logout: new Logout(identityRepo, identityUnit, refreshTokens, clock),
        logoutAll: new LogoutAll(identityUnit, clock),
        allowedOrigins: ["http://localhost:3000"],
        cookieSecure: false,
        clock,
    };
    const app = createApplication(undefined, identityDependencies, undefined, undefined, undefined, undefined, undefined, service);

    const revokedActor = await fixture.actor(fixture.ownerId, ["REQUESTER"]);
    const revokedToken = await tokens.Sign(revokedActor.account.id, revokedActor.family.id, revokedActor.account.authVersion);
    const validResponse = await app.handle(new Request("http://localhost/api/v1/reports/requests/pdf", {
        method: "POST",
        headers: { authorization: `Bearer ${revokedToken}`, "content-type": "application/json", origin: "http://localhost:3000" },
        body: JSON.stringify({ dimension: "STATUS" }),
    }));
    expect(validResponse.status).toBe(200);
    expect(validResponse.headers.get("content-type")).toBe("application/pdf");

    await db.update(sessionFamilies).set({ revokedAt: new Date() }).where(eq(sessionFamilies.id, revokedActor.family.id));
    await expect(service.ExportPdf(revokedActor, reportSearchSchema.parse({}))).rejects.toMatchObject({ code: "UNAUTHENTICATED" });
    const revokedHttpResponse = await app.handle(new Request("http://localhost/api/v1/reports/requests/pdf", {
        method: "POST",
        headers: { authorization: `Bearer ${revokedToken}`, "content-type": "application/json", origin: "http://localhost:3000" },
        body: JSON.stringify({ dimension: "STATUS" }),
    }));
    await expectHttpError(revokedHttpResponse, 401);

    const disabledActor = await fixture.actor(fixture.foreignId, ["REQUESTER"]);
    const disabledToken = await tokens.Sign(disabledActor.account.id, disabledActor.family.id, disabledActor.account.authVersion);
    await db.update(users).set({ isActive: false }).where(eq(users.id, fixture.foreignId));
    await expect(service.ExportPdf(disabledActor, reportSearchSchema.parse({}))).rejects.toMatchObject({ code: "UNAUTHENTICATED" });
    const disabledHttpResponse = await app.handle(new Request("http://localhost/api/v1/reports/requests/pdf", {
        method: "POST",
        headers: { authorization: `Bearer ${disabledToken}`, "content-type": "application/json", origin: "http://localhost:3000" },
        body: JSON.stringify({ dimension: "STATUS" }),
    }));
    await expectHttpError(disabledHttpResponse, 401);
});

test("FT-050-G concurrent PDF reads are internally consistent and create zero persistent rows", async () =>
{
    const fixture = await reportingFixture(db);
    const owner = await fixture.actor(fixture.ownerId, ["REQUESTER"]);
    const observer = createTestDatabase();

    const beforeRequests = await db.select().from(requests);
    const beforeAudit = await db.select().from(requestAuditEvents);
    const beforeOutbox = await db.select().from(requestOutboxEvents);

    const statusQuery = reportSearchSchema.parse({ dimension: "STATUS" });
    const deptQuery = reportSearchSchema.parse({ dimension: "DEPARTMENT" });

    const [expectedStatus, expectedDept, pdf1, pdf2, pdf3] = await Promise.all([
        service.Search(owner, statusQuery),
        service.Search(owner, deptQuery),
        service.ExportPdf(owner, statusQuery),
        service.ExportPdf(owner, statusQuery),
        service.ExportPdf(owner, deptQuery),
    ]);

    for (const bytes of [pdf1, pdf2, pdf3])
    {
        assertValidPdfEnvelope(bytes);
    }

    const parsed1 = await extractPdfText(pdf1);
    const parsed2 = await extractPdfText(pdf2);
    const parsed3 = await extractPdfText(pdf3);

    expect(parsed1.fullText).toContain(`Groups on page: ${expectedStatus.items.length}`);
    expect(parsed2.fullText).toContain(`Groups on page: ${expectedStatus.items.length}`);
    expect(parsed3.fullText).toContain(`Groups on page: ${expectedDept.items.length}`);

    expect(await db.select().from(requests)).toEqual(beforeRequests);
    expect(await db.select().from(requestAuditEvents)).toEqual(beforeAudit);
    expect(await db.select().from(requestOutboxEvents)).toEqual(beforeOutbox);

    const originalSearch = ReportingRepository.prototype.Search;
    const barrier = vi.spyOn(ReportingRepository.prototype, "Search").mockImplementationOnce(async function(this: ReportingRepository, ...args)
    {
        await observer.connection.insert(requests).values({
            id: randomUUID(),
            requesterId: fixture.ownerId,
            typeId: fixture.typeId,
            title: "Concurrent snapshot request",
            justification: "Private",
            priority: "HIGH",
            status: "DRAFT",
        });
        return originalSearch.apply(this, args);
    });

    try
    {
        const snapshotPdf = await service.ExportPdf(owner, statusQuery);
        assertValidPdfEnvelope(snapshotPdf);
        const snapshotParsed = await extractPdfText(snapshotPdf);
        expect(snapshotParsed.fullText).toContain("Total on page: 6");
    }
    finally
    {
        barrier.mockRestore();
        await observer.Close();
    }

    expect(await db.select().from(requests)).toHaveLength(beforeRequests.length + 1);
    expect(await db.select().from(requestAuditEvents)).toEqual(beforeAudit);
    expect(await db.select().from(requestOutboxEvents)).toEqual(beforeOutbox);
});

test("Thai label sorting is applied before pagination and shared with PDF export", async () =>
{
    const fixture = await reportingFixture(db);
    const actor = await fixture.actor(fixture.ownerId, ["REQUESTER"]);
    const query = reportSearchSchema.parse({ dimension: "STATUS", orderBy: "label asc", pageSize: 2, pageNumber: 2 });

    expect((await service.Search(actor, query)).items.map(({ key }) => key)).toEqual(["PENDING", "REJECTED"]);
    const thai = await service.Search(actor, query, "th");
    expect(thai.items.map(({ key }) => key)).toEqual(["REJECTED", "PENDING"]);
    expect(thai.pagination).toMatchObject({ currentPage: 2, totalCount: 6, totalPages: 3 });
    expect((await service.Search(actor, { ...query, pageNumber: 1 }, "th")).items.map(({ key }) => key))
        .toEqual(["DRAFT", "WITHDRAWN"]);
    expect((await service.Search(actor, { ...query, pageNumber: 1, orderBy: "label desc" }, "th")).items.map(({ key }) => key))
        .toEqual(["APPROVED", "RETURNED"]);
    const outcomes = reportSearchSchema.parse({ dimension: "OUTCOME", orderBy: "label asc", searchTerm: { name: "label", value: "REJ" } });
    expect((await service.Search(actor, outcomes, "th")).items.map(({ key }) => key)).toEqual(["REJECTED"]);

    const bytes = await service.ExportPdf(actor, query, "th");
    const { fullText } = await extractPdfText(bytes);
    expect(fullText).toContain("REJECTED 1");
    expect(fullText).toContain("PENDING 1");
    expect(fullText.indexOf("REJECTED 1")).toBeLessThan(fullText.indexOf("PENDING 1"));
    expect(fullText).not.toContain("APPROVED 1");
});

test("Thai department labels sort using Thai collation, including the unassigned group", async () =>
{
    const fixture = await reportingFixture(db);
    const actor = await fixture.actor(fixture.ownerId, ["REQUESTER"]);
    const departmentId = randomUUID();
    await db.update(departments).set({ name: `เก็บเอกสาร ${fixture.departmentId}` }).where(eq(departments.id, fixture.departmentId));
    await db.insert(departments).values({ id: departmentId, code: departmentId, name: `ขนส่ง ${departmentId}` });
    await db.insert(requests).values({
        id: randomUUID(), requesterId: fixture.ownerId, typeId: fixture.typeId, departmentId,
        title: "Delivery fixture", justification: "Private", priority: "MEDIUM", status: "DRAFT",
    });

    const query = reportSearchSchema.parse({ dimension: "DEPARTMENT", orderBy: "label asc" });
    expect((await service.Search(actor, query, "th")).items.map(({ key }) => key))
        .toEqual([fixture.departmentId, departmentId, "UNASSIGNED"]);
});
