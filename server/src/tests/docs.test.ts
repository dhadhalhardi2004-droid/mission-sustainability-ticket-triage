import assert from "node:assert/strict";
import test from "node:test";
import request from "supertest";
import { app } from "../app-core.js";

test("OpenAPI document is reachable and describes every registered API operation", async () => {
  const response = await request(app).get("/api/docs/openapi.json").expect(200);
  assert.equal(response.body.openapi, "3.1.0");
  assert.equal(response.body.info.title, "Mission Sustainability Ticket Triage API");
  const documented = response.body.paths as Record<string, Record<string, unknown>>;
  const expectedOperations: Record<string, string[]> = {
    "/docs/openapi.json": ["get"],
    "/health": ["get"], "/health/ready": ["get"],
    "/auth/login": ["post"], "/auth/logout": ["post"], "/auth/me": ["get"],
    "/auth/google/nonce": ["get"], "/auth/google": ["post"], "/auth/otp/request": ["post"], "/auth/otp/verify": ["post"],
    "/tickets": ["get", "post"], "/tickets/stats": ["get"], "/tickets/{id}": ["get"],
    "/tickets/{id}/classification": ["patch"], "/tickets/{id}/status": ["patch"],
    "/tickets/{id}/retriage": ["post"], "/tickets/{id}/notes": ["post"],
    "/customer/tickets": ["get", "post"], "/customer/tickets/{id}": ["get"],
    "/admin/analytics": ["get"], "/admin/agents": ["get", "post"], "/admin/agents/{id}/status": ["patch"],
  };
  assert.deepEqual(Object.keys(documented).sort(), Object.keys(expectedOperations).sort());
  for (const [path, methods] of Object.entries(expectedOperations)) {
    const operations = Object.keys(documented[path] ?? {}).filter((method) => ["get", "post", "put", "patch", "delete", "options", "head", "trace"].includes(method)).sort();
    assert.deepEqual(operations, methods.sort(), `Documented operations should match the API for ${path}`);
  }
  assert.equal(documented["/admin/analytics"]?.get !== undefined, true);
  assert.equal(response.body.components.securitySchemes.AccessCookie.in, "cookie");
  assert.deepEqual(documented["/auth/google"]?.post && (documented["/auth/google"]?.post as { requestBody?: { content?: { "application/json"?: { schema?: { $ref?: string } } } } }).requestBody?.content?.["application/json"]?.schema?.$ref, "#/components/schemas/GoogleAuthRequest");
  assert.deepEqual(response.body.components.schemas.GoogleAuthRequest.required, ["credential", "nonce"]);
  assert.equal(documented["/tickets/{id}/notes"]?.post !== undefined, true);
  assert.match((documented["/tickets/{id}/status"]?.patch as { description: string }).description, /written atomically/);
  assert.deepEqual(response.body.components.schemas.TicketStatusHistoryEntry.required, ["id", "actor", "previousStatus", "newStatus", "source", "createdAt"]);
  assert.equal(response.body.components.schemas.TicketDetailsResponse.properties.data.properties.statusHistory.type, "array");
  assert.equal(response.body.components.schemas.TicketSummary.properties.triageHistory.items.properties.predictionId.format, "uuid");
  assert.equal(response.body.components.schemas.TicketDetailsResponse.properties.data.properties.corrections.items.properties.predictionId.type instanceof Array, true);
});
