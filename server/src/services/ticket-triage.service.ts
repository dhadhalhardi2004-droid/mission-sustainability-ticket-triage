import { performance } from "node:perf_hooks";
import { env } from "../config/env.js";
import { TICKET_CATEGORIES } from "../constants/ticket.js";
import { AiProviderError } from "../integrations/ai/ai-provider.error.js";
import { createAiProvider } from "../integrations/ai/ai-provider.factory.js";
import type { AiProvider, TriageInput } from "../integrations/ai/ai-provider.interface.js";
import { triageResultSchema, type TriageClassification } from "../integrations/ai/schemas/triage-result.schema.js";
import type { Classification, TriageProvider, TriageStatus } from "../types/domain.js";

export interface TicketTriageOutcome {
  classification: Classification;
  provider: Exclude<TriageProvider, "none">;
  status: Extract<TriageStatus, "completed" | "fallback">;
  durationMs: number;
  aiAttempts: number;
  successfulAiAttempts: number;
  failedAiAttempts: number;
  aiDurationMs: number | null;
  triagedAt: Date;
}

type ProviderFactory = () => AiProvider;

function parseProviderResult(value: unknown): TriageClassification {
  const parsedValue = typeof value === "string" ? JSON.parse(value) as unknown : value;
  return triageResultSchema.parse(parsedValue);
}

function wait(milliseconds: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, milliseconds));
}

export function classifyWithRules(ticket: TriageInput): Classification {
  const content = `${ticket.subject}\n${ticket.message}`.toLowerCase();
  let category: Classification["category"] = "other";

  if (/\b(refund|money back|reimburse|chargeback|return my money)\b/.test(content)) category = "refund";
  else if (/\b(invoice|billing|bill|charged|charge|payment|credit card|debit card)\b/.test(content)) category = "billing";
  else if (/\b(delivery|deliver|shipping|shipped|tracking|package|parcel|shipment|arrived)\b/.test(content)) category = "delivery";
  else if (/\b(login|log in|sign in|password|account|locked out|reset credentials)\b/.test(content)) category = "account";
  else if (/\b(error|bug|crash|not working|doesn't work|cannot open|technical|app is down)\b/.test(content)) category = "technical";
  else if (/\b(product|size|colour|color|material|feature|ingredients|specification|how does)\b/.test(content)) category = "product_question";

  const hasImmediateSafetyRisk = /\b(fire|smoke|electric shock|injured|injury|unsafe|safety hazard|medical emergency)\b/.test(content);
  const hasSeriousImpact = /\b(fraud|unauthori[sz]ed charge|charged twice|duplicate charge|account takeover|locked out|business stopped)\b/.test(content);
  const hasNegativeSentiment = /\b(disappointed|upset|broken|late|missing|problem|issue|failed|wrong)\b/.test(content);
  const hasAngrySentiment = /\b(angry|furious|outraged|ridiculous|scam|unacceptable)\b/.test(content);
  const hasPositiveSentiment = /\b(thank you|thanks|great|excellent|love it|appreciate)\b/.test(content);

  const priority: Classification["priority"] = hasImmediateSafetyRisk
    ? "urgent"
    : hasSeriousImpact
      ? "high"
      : category === "refund" || category === "billing" || category === "delivery" || hasNegativeSentiment
        ? "medium"
        : "low";
  const sentiment: Classification["sentiment"] = hasAngrySentiment
    ? "angry"
    : hasNegativeSentiment
      ? "negative"
      : hasPositiveSentiment
        ? "positive"
        : "neutral";

  const summarySubject = ticket.subject.trim().slice(0, 220);
  const summary = `Customer request about: ${summarySubject}`.slice(0, 300);

  return { category, priority, sentiment, summary };
}

export class TicketTriageService {
  constructor(
    private readonly providerFactory: ProviderFactory = createAiProvider,
    private readonly maxAttempts = env.AI_MAX_ATTEMPTS,
  ) {}

  async triage(ticket: TriageInput): Promise<TicketTriageOutcome> {
    const startedAt = performance.now();
    let provider: AiProvider;
    let aiAttempts = 0;
    let successfulAiAttempts = 0;
    let failedAiAttempts = 0;

    try {
      provider = this.providerFactory();
    } catch (error) {
      return this.fallback(ticket, startedAt, error, undefined, aiAttempts, successfulAiAttempts, failedAiAttempts);
    }

    for (let attempt = 1; attempt <= this.maxAttempts; attempt += 1) {
      try {
        aiAttempts += 1;
        const classification = parseProviderResult(await provider.classify(ticket));
        successfulAiAttempts += 1;
        return {
          classification,
          provider: provider.name,
          status: "completed",
          durationMs: Math.round(performance.now() - startedAt),
          aiAttempts,
          successfulAiAttempts,
          failedAiAttempts,
          aiDurationMs: Math.round(performance.now() - startedAt),
          triagedAt: new Date(),
        };
      } catch (error) {
        failedAiAttempts += 1;
        const retryable = error instanceof AiProviderError && error.retryable;
        console.warn("AI ticket triage attempt failed", {
          provider: provider.name,
          attempt,
          errorType: error instanceof Error ? error.name : "UnknownError",
        });
        if (retryable && attempt < this.maxAttempts) {
          await wait(100 * attempt);
          continue;
        }
        return this.fallback(ticket, startedAt, error, provider.name, aiAttempts, successfulAiAttempts, failedAiAttempts);
      }
    }

    return this.fallback(ticket, startedAt, undefined, provider.name, aiAttempts, successfulAiAttempts, failedAiAttempts);
  }

  private fallback(
    ticket: TriageInput,
    startedAt: number,
    error?: unknown,
    providerName?: string,
    aiAttempts = 0,
    successfulAiAttempts = 0,
    failedAiAttempts = 0,
  ): TicketTriageOutcome {
    if (error) {
      console.warn("AI ticket triage using rule-based fallback", {
        provider: providerName ?? env.AI_PROVIDER,
        errorType: error instanceof Error ? error.name : "UnknownError",
      });
    }
    const category = classifyWithRules(ticket);
    if (!TICKET_CATEGORIES.includes(category.category)) {
      throw new Error("Rule-based classification generated an unsupported category");
    }
    const validated = triageResultSchema.parse(category);
    return {
      classification: validated,
      provider: "rule_based",
      status: "fallback",
      durationMs: Math.round(performance.now() - startedAt),
      aiAttempts,
      successfulAiAttempts,
      failedAiAttempts,
      aiDurationMs: aiAttempts > 0 ? Math.round(performance.now() - startedAt) : null,
      triagedAt: new Date(),
    };
  }
}
