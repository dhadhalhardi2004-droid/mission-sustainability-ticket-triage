import { env } from "../../config/env.js";
import { AiProviderError } from "./ai-provider.error.js";
import type { AiProvider } from "./ai-provider.interface.js";
import { OpenAiTriageProvider } from "./providers/openai.provider.js";

export function createAiProvider(): AiProvider {
  if (env.AI_PROVIDER !== "openai") {
    throw new AiProviderError("Configured AI provider is not available", false);
  }
  if (!env.AI_API_KEY) {
    throw new AiProviderError("AI provider credentials are not configured", false);
  }

  return new OpenAiTriageProvider(env.AI_API_KEY, env.AI_MODEL, env.AI_TIMEOUT_MS);
}
