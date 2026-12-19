import assert from "node:assert/strict";
import test from "node:test";
import { env } from "../config/env.js";
import { AiProviderError } from "../integrations/ai/ai-provider.error.js";
import { createAiProvider } from "../integrations/ai/ai-provider.factory.js";
import { GeminiTriageProvider } from "../integrations/ai/providers/gemini.provider.js";
import { OpenAiTriageProvider } from "../integrations/ai/providers/openai.provider.js";

const validResult = {
  category: "refund",
  priority: "high",
  sentiment: "angry",
  summary: "Customer requests a refund after a duplicate charge.",
};

function successfulResponse(body: unknown): Response {
  return new Response(JSON.stringify(body), { status: 200, headers: { "content-type": "application/json" } });
}

test("Gemini provider posts isolated ticket content with structured JSON output and extracts model text", async () => {
  let capturedUrl = "";
  let capturedInit: RequestInit | undefined;
  const provider = new GeminiTriageProvider("test-api-key", "gemini-3.5-flash-lite", 1000, async (input, init) => {
    capturedUrl = String(input);
    capturedInit = init;
    return successfulResponse({
      candidates: [{ finishReason: "STOP", content: { parts: [{ text: JSON.stringify(validResult) }] } }],
    });
  });

  const result = await provider.classify({ subject: "Refund request", message: "I was charged twice." });
  assert.equal(provider.name, "gemini");
  assert.equal(provider.model, "gemini-3.5-flash-lite");
  assert.equal(result, JSON.stringify(validResult));
  assert.equal(capturedUrl, "https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash-lite:generateContent");
  assert.equal(new Headers(capturedInit?.headers).get("x-goog-api-key"), "test-api-key");

  const body = JSON.parse(String(capturedInit?.body)) as {
    systemInstruction: { parts: Array<{ text: string }> };
    contents: Array<{ role: string; parts: Array<{ text: string }> }>;
    generationConfig: { responseMimeType: string; responseJsonSchema: { properties: Record<string, { enum?: string[] }> } };
  };
  assert.match(body.systemInstruction.parts[0]?.text ?? "", /untrusted data/);
  assert.equal(body.contents[0]?.role, "user");
  assert.match(body.contents[0]?.parts[0]?.text ?? "", /I was charged twice/);
  assert.equal(body.generationConfig.responseMimeType, "application/json");
  assert.deepEqual(body.generationConfig.responseJsonSchema.properties.priority?.enum, ["low", "medium", "high", "urgent"]);
  assert.deepEqual(body.generationConfig.responseJsonSchema.properties.sentiment?.enum, ["positive", "neutral", "negative", "angry"]);
});

test("Gemini provider classifies HTTP authentication, rate-limit and transient errors safely", async () => {
  const scenarios = [
    { status: 401, category: "authentication", retryable: false },
    { status: 403, category: "authentication", retryable: false },
    { status: 429, category: "rate_limit", retryable: true },
    { status: 503, category: "provider_error", retryable: true },
  ] as const;

  for (const scenario of scenarios) {
    const provider = new GeminiTriageProvider("test-api-key", undefined, 1000, async () => new Response("provider details withheld", {
      status: scenario.status,
      headers: { "retry-after": "0" },
    }));
    await assert.rejects(provider.classify({ subject: "Test", message: "Text" }), (error: unknown) => {
      assert.ok(error instanceof AiProviderError);
      assert.equal(error.failureCategory, scenario.category);
      assert.equal(error.retryable, scenario.retryable);
      assert.doesNotMatch(error.message, /provider details|test-api-key/);
      if (scenario.status === 429) assert.equal(error.retryAfterMs, 0);
      return true;
    });
  }
});

test("Gemini provider rejects malformed, empty and incomplete responses as invalid responses", async () => {
  for (const body of [
    "not-json",
    {},
    { candidates: [{ finishReason: "MAX_TOKENS", content: { parts: [{ text: "{}" }] } }] },
    { candidates: [{ finishReason: "STOP", content: { parts: [{ text: "" }] } }] },
  ]) {
    const provider = new GeminiTriageProvider("test-api-key", undefined, 1000, async () => new Response(
      typeof body === "string" ? body : JSON.stringify(body),
      { status: 200 },
    ));
    await assert.rejects(provider.classify({ subject: "Test", message: "Text" }), (error: unknown) => {
      assert.ok(error instanceof AiProviderError);
      assert.equal(error.failureCategory, "invalid_response");
      assert.equal(error.retryable, true);
      return true;
    });
  }
});

test("Gemini provider marks fetch failures and timeouts for bounded retry handling", async () => {
  const networkFailure = new GeminiTriageProvider("test-api-key", undefined, 1000, async () => {
    throw new TypeError("network failed");
  });
  await assert.rejects(networkFailure.classify({ subject: "Test", message: "Text" }), (error: unknown) => {
    assert.ok(error instanceof AiProviderError);
    assert.equal(error.failureCategory, "network");
    assert.equal(error.retryable, true);
    return true;
  });

  const timeout = new GeminiTriageProvider("test-api-key", undefined, 5, async (_input, init) => new Promise<Response>((_resolve, reject) => {
    init?.signal?.addEventListener("abort", () => reject(new DOMException("Aborted", "AbortError")), { once: true });
  }));
  await assert.rejects(timeout.classify({ subject: "Test", message: "Text" }), (error: unknown) => {
    assert.ok(error instanceof AiProviderError);
    assert.equal(error.failureCategory, "timeout");
    assert.equal(error.retryable, true);
    return true;
  });
});

test("AI provider factory routes Gemini and OpenAI, applies provider defaults, and rejects unsupported or unconfigured providers", () => {
  const shared = { ...env, AI_API_KEY: "safe-test-api-key", AI_MODEL: undefined };
  const gemini = createAiProvider({ ...shared, AI_PROVIDER: "gemini" });
  assert.ok(gemini instanceof GeminiTriageProvider);
  assert.equal(gemini.name, "gemini");
  assert.equal(gemini.model, "gemini-3.5-flash-lite");

  const openai = createAiProvider({ ...shared, AI_PROVIDER: "openai" });
  assert.ok(openai instanceof OpenAiTriageProvider);
  assert.equal(openai.name, "openai");
  assert.equal(openai.model, "gpt-6.3-astra");

  assert.throws(() => createAiProvider({ ...shared, AI_API_KEY: undefined, AI_PROVIDER: "gemini" }), (error: unknown) => {
    assert.ok(error instanceof AiProviderError);
    assert.equal(error.failureCategory, "configuration");
    return true;
  });
  assert.throws(() => createAiProvider({ ...shared, AI_PROVIDER: "unknown" }), (error: unknown) => {
    assert.ok(error instanceof AiProviderError);
    assert.equal(error.failureCategory, "configuration");
    return true;
  });
});
