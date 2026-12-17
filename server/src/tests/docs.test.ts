import assert from "node:assert/strict";
import test from "node:test";
import request from "supertest";
import { app } from "../app.js";

test("OpenAPI document is reachable and describes every registered API operation", async () => {
  const response = await request(app).get("/api/docs/openapi.json").expect(200);
  assert.equal(response.body.openapi, "3.1.0");
  assert.equal(response.body.info.title, "Mission Sustainability Ticket Triage API");
  const documented = response.body.paths as Record<string, Record<string, unknown>>;
  for (const path of [
    "/health", "/auth/login", "/auth/logout", "/auth/me", "/tickets", "/tickets/stats",
    "/tickets/{id}", "/tickets/{id}/classification", "/tickets/{id}/status", "/tickets/{id}/retriage",
    "/admin/analytics", "/admin/agents", "/admin/agents/{id}/status",
  ]) assert.ok(documented[path], `Missing API path ${path}`);
  assert.equal(documented["/admin/analytics"]?.get !== undefined, true);
  assert.equal(response.body.components.securitySchemes.AccessCookie.in, "cookie");
});
