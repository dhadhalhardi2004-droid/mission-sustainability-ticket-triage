import { TICKET_CATEGORIES, TICKET_PRIORITIES, TICKET_SENTIMENTS } from "../../../constants/ticket.js";
import { AiProviderError } from "../ai-provider.error.js";
import type { AiProvider, TriageInput } from "../ai-provider.interface.js";
import { buildTriageInput } from "../prompts/ticket-triage.prompt.js";

export const DEFAULT_GEMINI_MODEL = "gemini-3.5-flash-lite";
const GEMINI_API_BASE_URL = "https://generativelanguage.googleapis.com/v1beta/models";

type GeminiProviderResponse = {
  candidates?: Array<{
    finishReason?: string;
    content?: { parts?: Array<{ text?: string }> };
  }>;
};

function retryAfterMs(headers: Headers): number | null {
  const value = headers.get("retry-after");
  if (!value) return null;
  const seconds = Number(value);
  if (Number.isFinite(seconds) && seconds >= 0) return Math.ceil(seconds * 1000);
  const timestamp = Date.parse(value);
  return Number.isNaN(timestamp) ? null : Math.max(0, timestamp - Date.now());
}

function errorForHttpStatus(status: number, headers: Headers): AiProviderError {
  if (status === 401 || status === 403) {
    return new AiProviderError("Gemini authentication failed", false, "authentication");
  }
  if (status === 429) {
    return new AiProviderError("Gemini rate limit reached", true, "rate_limit", retryAfterMs(headers));
  }
  if (status === 408 || status === 504) {
    return new AiProviderError("Gemini request timed out", true, "timeout");
  }
  return new AiProviderError("Gemini provider request failed", status >= 500, "provider_error");
}

export class GeminiTriageProvider implements AiProvider {
  readonly name = "gemini" as const;

  constructor(
    private readonly apiKey: string,
    readonly model: string = DEFAULT_GEMINI_MODEL,
    private readonly timeoutMs = 10_000,
    private readonly fetcher: typeof fetch = fetch,
  ) {}

  async classify(ticket: TriageInput): Promise<unknown> {
    const [systemMessage, userMessage] = buildTriageInput(ticket);
    if (!systemMessage || !userMessage) {
      throw new AiProviderError("Gemini triage prompt is incomplete", false, "configuration");
    }
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), this.timeoutMs);
    try {
      const response = await this.fetcher(
        `${GEMINI_API_BASE_URL}/${encodeURIComponent(this.model)}:generateContent`,
        {
          method: "POST",
          headers: {
            "content-type": "application/json",
            "x-goog-api-key": this.apiKey,
          },
          signal: controller.signal,
          body: JSON.stringify({
            systemInstruction: { parts: [{ text: systemMessage.content }] },
            contents: [{ role: "user", parts: [{ text: userMessage.content }] }],
            generationConfig: {
              temperature: 0,
              maxOutputTokens: 300,
              responseMimeType: "application/json",
              responseJsonSchema: {
                type: "OBJECT",
                properties: {
                  category: { type: "STRING", enum: [...TICKET_CATEGORIES] },
                  priority: { type: "STRING", enum: [...TICKET_PRIORITIES] },
                  sentiment: { type: "STRING", enum: [...TICKET_SENTIMENTS] },
                  summary: { type: "STRING" },
                },
                required: ["category", "priority", "sentiment", "summary"],
                propertyOrdering: ["category", "priority", "sentiment", "summary"],
              },
            },
          }),
        },
      );
      if (!response.ok) throw errorForHttpStatus(response.status, response.headers);

      let payload: GeminiProviderResponse;
      try {
        payload = await response.json() as GeminiProviderResponse;
      } catch {
        throw new AiProviderError("Gemini returned an invalid response", true, "invalid_response");
      }

      if (!payload || typeof payload !== "object") {
        throw new AiProviderError("Gemini returned an invalid response", true, "invalid_response");
      }
      const candidate = payload.candidates?.[0];
      if (!candidate || typeof candidate !== "object" || candidate.finishReason !== "STOP") {
        throw new AiProviderError("Gemini returned no complete classification", true, "invalid_response");
      }
      const parts = candidate.content?.parts;
      if (!Array.isArray(parts)) throw new AiProviderError("Gemini returned an invalid response", true, "invalid_response");
      const text = parts
        .filter((part): part is { text: string } => typeof part === "object" && part !== null && typeof part.text === "string")
        .map((part) => part.text)
        .join("")
        .trim();
      if (!text) throw new AiProviderError("Gemini returned an empty classification", true, "invalid_response");
      return text;
    } catch (error) {
      if (error instanceof AiProviderError) throw error;
      if (controller.signal.aborted || (error instanceof Error && error.name === "AbortError")) {
        throw new AiProviderError("Gemini request timed out", true, "timeout");
      }
      if (error instanceof TypeError) {
        throw new AiProviderError("Gemini connection failed", true, "network");
      }
      throw new AiProviderError("Gemini provider request failed", false, "provider_error");
    } finally {
      clearTimeout(timeout);
    }
  }
}
