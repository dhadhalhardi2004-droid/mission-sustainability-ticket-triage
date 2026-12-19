import assert from "node:assert/strict";
import test from "node:test";
import { classifyProviderFailure } from "../integrations/ai/providers/openai.provider.js";

test("OpenAI provider failures are safely categorized for retries and triage metadata", () => {
  assert.deepEqual(classifyProviderFailure({ status: 401 }), { retryable: false, category: "authentication" });
  assert.deepEqual(classifyProviderFailure({ status: 403 }), { retryable: false, category: "authentication" });
  assert.deepEqual(classifyProviderFailure({ status: 429 }), { retryable: true, category: "rate_limit" });
  assert.deepEqual(classifyProviderFailure({ status: 429, headers: { "retry-after": "0.25" } }), {
    retryable: true,
    category: "rate_limit",
    retryAfterMs: 250,
  });
  assert.deepEqual(classifyProviderFailure({ status: 429, headers: { get: (name: string) => name === "retry-after" ? "2" : null } }), {
    retryable: true,
    category: "rate_limit",
    retryAfterMs: 2000,
  });
  assert.deepEqual(classifyProviderFailure({ status: 408 }), { retryable: true, category: "timeout" });
  assert.deepEqual(classifyProviderFailure({ status: 503 }), { retryable: true, category: "provider_error" });
  assert.deepEqual(classifyProviderFailure(new Error("request timed out")), { retryable: true, category: "timeout" });
  assert.deepEqual(classifyProviderFailure(new Error("network connection failed")), { retryable: true, category: "network" });
  assert.deepEqual(classifyProviderFailure(new Error("unexpected error")), { retryable: false, category: "provider_error" });
});
