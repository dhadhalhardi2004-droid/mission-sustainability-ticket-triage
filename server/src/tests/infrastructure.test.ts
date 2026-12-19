import assert from "node:assert/strict";
import express from "express";
import mongoose from "mongoose";
import request from "supertest";
import { test } from "node:test";
import { safeMongoConnectionError } from "../config/database.js";
import { isTrustedClientOrigin } from "../config/trusted-origins.js";
import { safeVercelInitializationError } from "../utils/safe-initialization-error.js";
import { resolveCompiledAppCorePath } from "../utils/compiled-app-core-path.js";
import { createReadinessHandler } from "../controllers/health.controller.js";
import { API_RATE_LIMIT_RESPONSE, app, createApiRateLimiter } from "../app-core.js";
import vercelApp from "../app.js";
import { TicketTriageRecoveryWorker } from "../services/ticket-triage-recovery.service.js";
import type { TicketTriageRecoveryService } from "../services/ticket-triage-recovery.service.js";

test("Mongo connection error logs contain only safe type, category, and whitelisted code", () => {
  const sensitiveMessage = "Failed mongodb://admin:super-secret@db.example.invalid/app?replicaSet=rs0";
  const error = Object.assign(new Error(sensitiveMessage), {
    name: "MongoServerSelectionError",
    code: "ETIMEDOUT",
  });
  const metadata = safeMongoConnectionError(error);
  assert.deepEqual(metadata, {
    category: "timeout",
    code: "ETIMEDOUT",
    errorType: "MongoServerSelectionError",
  });
  assert.doesNotMatch(JSON.stringify(metadata), /super-secret|mongodb:\/\/|db\.example/);

  const originalError = console.error;
  const logged: unknown[][] = [];
  console.error = (...args: unknown[]) => { logged.push(args); };
  try {
    mongoose.connection.emit("error", error);
  } finally {
    console.error = originalError;
  }
  assert.equal(logged.length, 1);
  assert.doesNotMatch(JSON.stringify(logged), /super-secret|mongodb:\/\/|db\.example/);
});

test("Vercel initialization diagnostics include the failing step and safe details without secrets", () => {
  const diagnostic = safeVercelInitializationError("admin_bootstrap", Object.assign(
    new Error("No administrator exists. Configure INITIAL_ADMIN_EMAIL and INITIAL_ADMIN_PASSWORD. mongodb://user:db-password@cluster.invalid/app?token=query-token contact admin@example.test Authorization: Bearer access-token"),
    { code: "ERR_MODULE_NOT_FOUND" },
  ));
  assert.equal(diagnostic.step, "admin_bootstrap");
  assert.equal(diagnostic.errorName, "Error");
  assert.equal(diagnostic.errorCode, "ERR_MODULE_NOT_FOUND");
  assert.deepEqual(diagnostic.missingEnvironmentVariables, ["INITIAL_ADMIN_EMAIL", "INITIAL_ADMIN_PASSWORD"]);
  assert.match(diagnostic.message, /No administrator exists/);
  assert.doesNotMatch(diagnostic.message, /db-password|query-token|admin@example\.test|access-token/);

  const validation = safeVercelInitializationError("env_validation", new Error("Invalid environment configuration for: COOKIE_SAME_SITE"));
  assert.deepEqual(validation.environmentVariables, ["COOKIE_SAME_SITE"]);
});

test("readiness returns 200 only when the database probe is ready", async () => {
  let readyState = 1;
  const app = express();
  app.get("/ready", createReadinessHandler(async () => readyState === 1));

  const ready = await request(app).get("/ready").expect(200);
  assert.deepEqual(ready.body, { status: "ready", dependencies: { database: "available" } });

  readyState = 0; // disconnected
  const disconnected = await request(app).get("/ready").expect(503);
  assert.deepEqual(disconnected.body, { status: "not_ready", dependencies: { database: "unavailable" } });

  readyState = 2; // connecting/reconnecting
  const reconnecting = await request(app).get("/ready").expect(503);
  assert.deepEqual(reconnecting.body, { status: "not_ready", dependencies: { database: "unavailable" } });
  assert.doesNotMatch(JSON.stringify(reconnecting.body), /mongodb|password|credential|uri/i);
});

test("CORS allows the deployed frontend with credentials and answers API preflight without database access", async () => {
  const origin = "https://mission-sustainability-ticket-triag-fawn.vercel.app";
  assert.equal(isTrustedClientOrigin(origin), true);
  assert.equal(isTrustedClientOrigin("https://attacker.invalid"), false);

  const response = await request(app)
    .options("/api/auth/otp/request")
    .set("Origin", origin)
    .set("Access-Control-Request-Method", "POST")
    .set("Access-Control-Request-Headers", "content-type,x-csrf-token")
    .expect(204);
  assert.equal(response.headers["access-control-allow-origin"], origin);
  assert.equal(response.headers["access-control-allow-credentials"], "true");
  assert.match(response.headers["access-control-allow-methods"] ?? "", /POST/);
});

test("API root health endpoint responds without database initialization", async () => {
  const response = await request(app).get("/").expect(200);
  assert.deepEqual(response.body, { status: "ok", service: "mission-sustainability-api" });
});

test("Vercel entrypoint handles root and credentialed CORS preflight before loading application configuration", async () => {
  const origin = "https://mission-sustainability-ticket-triag-fawn.vercel.app";
  const root = await request(vercelApp).get("/").expect(200);
  assert.deepEqual(root.body, { status: "ok", service: "mission-sustainability-api" });
  const preflight = await request(vercelApp)
    .options("/api/auth/otp/request")
    .set("Origin", origin)
    .set("Access-Control-Request-Method", "POST")
    .set("Access-Control-Request-Headers", "content-type,x-csrf-token")
    .expect(204);
  assert.equal(preflight.headers["access-control-allow-origin"], origin);
  assert.equal(preflight.headers["access-control-allow-credentials"], "true");
});

test("Vercel route loader resolves compiled app-core from server or monorepo project roots", () => {
  assert.equal(
    resolveCompiledAppCorePath("/var/task/server", (path) => path === "/var/task/server/dist/app-core.js"),
    "/var/task/server/dist/app-core.js",
  );
  assert.equal(
    resolveCompiledAppCorePath("/var/task", (path) => path === "/var/task/server/dist/app-core.js"),
    "/var/task/server/dist/app-core.js",
  );
});

test("readiness converts ping errors into safe 503 responses", async () => {
  const app = express();
  app.get("/ready", createReadinessHandler(async () => { throw new Error("private connection string"); }));
  const response = await request(app).get("/ready").expect(503);
  assert.deepEqual(response.body, { status: "not_ready", dependencies: { database: "unavailable" } });
});

test("global API rate limits return a JSON error that clients can explain", async () => {
  const app = express();
  app.use(createApiRateLimiter(1, 60_000));
  app.get("/limited", (_request, response) => response.json({ data: { ok: true } }));

  await request(app).get("/limited").expect(200);
  const limited = await request(app).get("/limited").expect(429);
  assert.equal(limited.headers["content-type"]?.includes("application/json"), true);
  assert.deepEqual(limited.body, API_RATE_LIMIT_RESPONSE);
});

test("recovery worker shutdown settles a failed poll without leaking its error", async () => {
  const recovery = {
    processNext: async () => { throw new Error("private mongodb://user:secret@database.invalid/app"); },
  } as unknown as TicketTriageRecoveryService;
  const worker = new TicketTriageRecoveryWorker(recovery, 60_000);
  const originalWarn = console.warn;
  const logged: unknown[][] = [];
  console.warn = (...args: unknown[]) => { logged.push(args); };
  try {
    worker.start();
    await assert.doesNotReject(worker.stop());
  } finally {
    console.warn = originalWarn;
    await worker.stop();
  }
  assert.equal(logged.length, 1);
  assert.doesNotMatch(JSON.stringify(logged), /secret|mongodb:\/\/|database\.invalid/);
});
