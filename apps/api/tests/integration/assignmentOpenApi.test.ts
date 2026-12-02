import { expect, test } from "vitest";
import { createAssignmentOpenApi } from "../../src/Presentations/Routes/AssignmentRoutes";
import { createDecisionOpenApi } from "../../src/Presentations/Routes/DecisionRoutes";
test("RDB-CT-01 assignment OpenAPI contains scoped routes, UUID keys, direct DTOs and paging", () =>
{
    const document = createAssignmentOpenApi();
    expect(Object.keys(document.paths)).toHaveLength(6);
    expect(document.paths["/api/v1/approval-tasks/{id}/reassign"]!.post.parameters).toContainEqual({ name: "Idempotency-Key", in: "header", required: true, schema: { type: "string", format: "uuid" } });
    expect(document.paths["/api/v1/delegations"]!.post.parameters).toContainEqual({ name: "Idempotency-Key", in: "header", required: true, schema: { type: "string", format: "uuid" } });
    expect(document.paths["/api/v1/admin/approval-tasks/search"]!.post.responses[200]).toMatchObject({ headers: { "X-Pagination": expect.anything() }, content: { "application/json": { schema: { type: "array" } } } });
    expect(createDecisionOpenApi().paths["/api/v1/approval-tasks/bulk-decisions"].post.responses["200"].content["application/json"].schema).toMatchObject({ type: "object", additionalProperties: false });
});
