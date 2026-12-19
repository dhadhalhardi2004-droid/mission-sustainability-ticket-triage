import { env } from "../../config/env.js";
import { AiProviderError } from "./ai-provider.error.js";
import type { AiProvider } from "./ai-provider.interface.js";
import { GeminiTriageProvider, DEFAULT_GEMINI_MODEL } from "./providers/gemini.provider.js";
import { OpenAiTriageProvider } from "./providers/openai.provider.js";

export interface AiProviderConfiguration {
  AI_PROVIDER: string;
  AI_API_KEY?: string;
  AI_MODEL?: string;
  AI_TIMEOUT_MS: number;
}

export const DEFAULT_OPENAI_MODEL = "gpt-6.3-astra";

export function createAiProvider(configuration: AiProviderConfiguration = env): AiProvider {
  if (!configuration.AI_API_KEY) {
    throw new AiProviderError("AI provider credentials are not configured", false, "configuration");
  }

  if (configuration.AI_PROVIDER === "gemini") {
    return new GeminiTriageProvider(
      configuration.AI_API_KEY,
      configuration.AI_MODEL || DEFAULT_GEMINI_MODEL,
      configuration.AI_TIMEOUT_MS,
    );
  }
  if (configuration.AI_PROVIDER === "openai") {
    return new OpenAiTriageProvider(
      configuration.AI_API_KEY,
      configuration.AI_MODEL || DEFAULT_OPENAI_MODEL,
      configuration.AI_TIMEOUT_MS,
    );
  }
  throw new AiProviderError("Configured AI provider is not available", false, "configuration");
}
