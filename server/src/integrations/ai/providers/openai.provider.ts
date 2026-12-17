import OpenAI from "openai";
import { TICKET_CATEGORIES, TICKET_PRIORITIES, TICKET_SENTIMENTS } from "../../../constants/ticket.js";
import { AiProviderError } from "../ai-provider.error.js";
import type { AiProvider, TriageInput } from "../ai-provider.interface.js";
import { buildTriageInput } from "../prompts/ticket-triage.prompt.js";

function retryableProviderFailure(error: unknown): boolean {
  if (typeof error === "object" && error !== null && "status" in error) {
    const status = Number(error.status);
    return status === 429 || status >= 500;
  }
  return error instanceof Error && /timeout|connection|network|fetch/i.test(`${error.name} ${error.message}`);
}

export class OpenAiTriageProvider implements AiProvider {
  readonly name = "openai" as const;
  private readonly client: OpenAI;

  constructor(apiKey: string, model: string, timeoutMs: number) {
    this.client = new OpenAI({ apiKey, timeout: timeoutMs, maxRetries: 0 });
    this.model = model;
  }

  private readonly model: string;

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
                summary: { type: "string", minLength: 5, maxLength: 300 },
              },
              required: ["category", "priority", "sentiment", "summary"],
              additionalProperties: false,
            },
          },
        },
      });

      if (response.status !== "completed" || !response.output_text) {
        throw new AiProviderError("Provider returned no completed structured response", false);
      }
      return response.output_text;
    } catch (error) {
      if (error instanceof AiProviderError) throw error;
      throw new AiProviderError("OpenAI request failed", retryableProviderFailure(error));
    }
  }
}
