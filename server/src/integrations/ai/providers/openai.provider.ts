import { OpenAI } from "openai";
import { TICKET_CATEGORIES, TICKET_PRIORITIES, TICKET_SENTIMENTS } from "../../../constants/ticket.js";
import { AiProviderError } from "../ai-provider.error.js";
import type { AiProvider, TriageInput } from "../ai-provider.interface.js";
import { buildTriageInput } from "../prompts/ticket-triage.prompt.js";

function readRetryAfterMs(error: object): number | null {
  if (!("headers" in error) || typeof error.headers !== "object" || error.headers === null) return null;
  const headers = error.headers as { get?: (name: string) => string | null; [name: string]: unknown };
  const raw = typeof headers.get === "function"
    ? headers.get("retry-after")
    : typeof headers["retry-after"] === "string" ? headers["retry-after"] : null;
  if (!raw) return null;
  const seconds = Number(raw);
  if (Number.isFinite(seconds) && seconds >= 0) return Math.ceil(seconds * 1000);
  const date = Date.parse(raw);
  return Number.isNaN(date) ? null : Math.max(0, date - Date.now());
}

export function classifyProviderFailure(error: unknown): { retryable: boolean; category: "authentication" | "rate_limit" | "timeout" | "network" | "provider_error"; retryAfterMs?: number } {
  if (typeof error === "object" && error !== null && "status" in error) {
    const status = Number(error.status);
    if (status === 401 || status === 403) return { retryable: false, category: "authentication" };
    if (status === 429) {
      const retryAfterMs = readRetryAfterMs(error);
      return { retryable: true, category: "rate_limit", ...(retryAfterMs === null ? {} : { retryAfterMs }) };
    }
    if (status === 408) return { retryable: true, category: "timeout" };
    return { retryable: status >= 500, category: "provider_error" };
  }
  if (error instanceof Error && /timeout|timed[\s_-]?out|deadline/i.test(`${error.name} ${error.message}`)) return { retryable: true, category: "timeout" };
  if (error instanceof Error && /connection|network|fetch/i.test(`${error.name} ${error.message}`)) return { retryable: true, category: "network" };
  return { retryable: false, category: "provider_error" };
}

export class OpenAiTriageProvider implements AiProvider {
  readonly name = "openai" as const;
  private readonly client: OpenAI;

  constructor(apiKey: string, model: string, timeoutMs: number) {
    this.client = new OpenAI({ apiKey, timeout: timeoutMs, maxRetries: 0 });
    this.model = model;
  }

  readonly model: string;

  async classify(ticket: TriageInput): Promise<unknown> {
    try {
      const response = await this.client.responses.create({
        model: this.model,
        input: buildTriageInput(ticket),
        store: false,
        tools: [],
        max_output_tokens: 220,
        text: {
          format: {
            type: "json_schema",
            name: "support_ticket_triage",
            strict: true,
            schema: {
              type: "object",
              properties: {
                category: { type: "string", enum: [...TICKET_CATEGORIES] },
                priority: { type: "string", enum: [...TICKET_PRIORITIES] },
                sentiment: { type: "string", enum: [...TICKET_SENTIMENTS] },
                summary: { type: "string" },
              },
              required: ["category", "priority", "sentiment", "summary"],
              additionalProperties: false,
            },
          },
        },
      });

      if (response.status !== "completed" || !response.output_text) {
        throw new AiProviderError("Provider returned no completed structured response", true, "invalid_response");
      }
      return response.output_text;
    } catch (error) {
      if (error instanceof AiProviderError) throw error;
      const failure = classifyProviderFailure(error);
      throw new AiProviderError("OpenAI request failed", failure.retryable, failure.category, failure.retryAfterMs ?? null);
    }
  }
}
