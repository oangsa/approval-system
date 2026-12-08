import { expect, test } from "vitest";
import { changePasswordSchema, registerRequestSchema, createUserSchema, replaceRolesSchema, accountSearchSchema } from "@workflow/contracts";
import { createAccountOpenApi } from "../../src/Presentations/Routes/AccountOpenApi";
test("UM-CT-01 identity mutations use strict schemas and frozen public registration fields", () =>
{
    expect(Object.keys(registerRequestSchema.shape).sort()).toEqual(["displayName", "email", "password"]);
    expect(registerRequestSchema.parse({ email: " Synthetic@Example.test ", password: "Synthetic-password", displayName: " Synthetic " }).email).toBe("synthetic@example.test");
    expect(createUserSchema.parse({ email: "synthetic@example.test", displayName: "Synthetic", initialPassword: "Synthetic-password" }).roles).toEqual(["REQUESTER"]);
    expect(replaceRolesSchema.safeParse({ roles: [], expectedVersion: 0 }).success).toBe(false);
    expect(changePasswordSchema.safeParse({ currentPassword: "Synthetic-old", newPassword: "short" }).success).toBe(false);
    expect(accountSearchSchema.parse({ pageSize: 1 }).pageSize).toBe(1);
    expect(accountSearchSchema.safeParse({ search: [{ name: "departmentId", condition: "EQUAL", value: "REQUESTER" }] }).success).toBe(false);
    expect(accountSearchSchema.safeParse({ search: [{ name: "role", condition: "EQUAL", value: true }] }).success).toBe(false);
});
test("UM-CT-01 OpenAPI identifies one-time issuance and authenticated mutations", () =>
{
    const document = createAccountOpenApi();
    expect(document.paths["/api/v1/auth/register"]!.post).toMatchObject({ responses: { 201: { description: expect.any(String) } } });
    expect(document.paths["/api/v1/auth/recovery/password"]!.post).toMatchObject({ security: [] });
    expect(document.paths["/api/v1/auth/password/change"]!.post).toMatchObject({ security: [{ bearerAuth: [] }] });
    expect(Object.keys(document.paths["/api/v1/users/{id}"]!).sort()).toEqual(["get", "patch"]);
    expect(document.paths["/api/v1/users/{id}"]!.get).toMatchObject({ responses: { 200: { headers: { ETag: { schema: { type: "string" } } } } } });
});

test("B05 creation OpenAPI retains ETag and documents resource Location", () =>
{
    const document = createAccountOpenApi();
    for (const path of ["/api/v1/users", "/api/v1/departments"])
    {
        expect(document.paths[path]!.post).toMatchObject({ responses: { 201: { headers: { ETag: { schema: { type: "string" } }, Location: { schema: { type: "string", format: "uri-reference" } } } } } });
    }
});
test("B06 account text search validates single or distinct email/displayName fields", () =>
{
    for (const name of ["email", "displayName", "email,displayName", "displayName,email"])
    {
        expect(accountSearchSchema.parse({ searchTerm: { name, value: " synthetic " } }).searchTerm).toEqual({ name, value: "synthetic" });
    }
    for (const name of ["", "email,email", "displayName,unknown", "email,displayName,role", "password", "email,"])
    {
        expect(accountSearchSchema.safeParse({ searchTerm: { name, value: "synthetic" } }).success).toBe(false);
    }
});
