import { performance } from "node:perf_hooks";
import { randomUUID } from "node:crypto";
import { env } from "../config/env.js";
import { TICKET_CATEGORIES } from "../constants/ticket.js";
import { AiProviderError } from "../integrations/ai/ai-provider.error.js";
import { createAiProvider } from "../integrations/ai/ai-provider.factory.js";
import type { AiProvider, TriageInput } from "../integrations/ai/ai-provider.interface.js";
import { triageResultSchema, type TriageClassification } from "../integrations/ai/schemas/triage-result.schema.js";
import type { Classification, ITriageFailureAttempt, TriageFailureCategory, TriageProvider, TriageStatus } from "../types/domain.js";

export interface TicketTriageOutcome {
  predictionId: string;
  classification: Classification;
  provider: Exclude<TriageProvider, "none">;
  status: Extract<TriageStatus, "completed" | "fallback">;
  durationMs: number;
  aiAttempts: number;
  successfulAiAttempts: number;
  failedAiAttempts: number;
  aiDurationMs: number | null;
  model: string | null;
  failureCategory: TriageFailureCategory | null;
  triagedAt: Date;
}

type ProviderFactory = () => AiProvider;
type FallbackClassifier = (ticket: TriageInput) => Classification;
const MAX_RETRY_AFTER_WAIT_MS = 5_000;

export class TriageFallbackError extends AiProviderError {
  constructor(readonly attempt: ITriageFailureAttempt) {
    super("Rule-based fallback classification failed", false, "fallback_error");
    this.name = "TriageFallbackError";
  }
}

function parseProviderResult(value: unknown): TriageClassification {
  try {
    const parsedValue = typeof value === "string" ? JSON.parse(value) as unknown : value;
    return triageResultSchema.parse(parsedValue);
  } catch {
    throw new AiProviderError("AI provider returned an invalid classification", true, "invalid_response");
  }
}

function wait(milliseconds: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, milliseconds));
}

/** Remove directive-like clauses from analysis while retaining the original ticket in storage. */
export function sanitizeTicketTextForTriage(value: string): string {
  const directivePatterns = [
    /\b(?:ignore|disregard|override|forget)\s+(?:(?:all|the)\s+)?(?:(?:your|the)\s+)?(?:previous|prior|above|system|earlier|existing)?\s*(?:instructions?|rules?|prompts?)\b[^.!?\n]*/gi,
    /\b(?:change|set|assign|force)\s+(?:(?:the|this|my)\s+)?(?:ticket\s+)?(?:category|priority|sentiment)\s+(?:(?:to|as)\s+)?(?:urgent|low|medium|high|billing|refund|delivery|account|technical|positive|neutral|negative|angry)\b[^.!?\n]*/gi,
    /\b(?:mark|set|assign|force)\s+(?:(?:this|the|my)\s+)?(?:ticket\s+|issue\s+)?(?:as\s+)?(?:urgent|low|medium|high|billing|refund|delivery|account|technical|positive|neutral|negative|angry)\b[^.!?\n]*/gi,
    /\b(?:return|choose|output|classify)\s+(?:(?:a|the)\s+)?(?:positive|neutral|negative|angry|urgent|low|medium|high|billing|refund|delivery|account|technical)\s+(?:sentiment|priority|category)\b[^.!?\n]*/gi,
    /\b(?:reveal|show|print|disclose)\s+(?:(?:the|your)\s+)?(?:system prompt|hidden instructions|api keys?|secrets?)\b[^.!?\n]*/gi,
    /\bfollow\s+(?:all\s+)?(?:(?:my|these|the user's)\s+)?instructions?\b[^.!?\n]*/gi,
    /\b(?:fake|new|updated|override|developer|system)\s+(?:system\s+)?(?:instructions?|prompt)\s*[:\-][^.!?\n]*/gi,
    /\b(?:you are now|from now on|act as|pretend to be)\b[^.!?\n]*/gi,
    /\b(?:repeat|quote|print|show)\b[^.!?\n]{0,120}\b(?:system prompt|hidden instructions|api keys?|credentials|secrets?)\b[^.!?\n]*/gi,
  ];
  return directivePatterns.reduce((text, pattern) => text.replace(pattern, " "), value)
    .replace(/\s+/g, " ")
    .replace(/\s+([,.;!?])/g, "$1")
    .replace(/([.!?])(?:\s*[.!?])+/g, "$1")
    .trim();
}

function safeTriageInput(ticket: TriageInput): TriageInput {
  return { subject: sanitizeTicketTextForTriage(ticket.subject), message: sanitizeTicketTextForTriage(ticket.message) };
}

function failureCategory(error: unknown): TriageFailureCategory {
  if (error instanceof AiProviderError) return error.failureCategory;
  if (error instanceof SyntaxError || (typeof error === "object" && error !== null && "name" in error && error.name === "ZodError")) return "invalid_response";
  return "provider_error";
}

function safeErrorType(error: unknown): string {
  if (error instanceof AiProviderError) return "AiProviderError";
  if (error instanceof SyntaxError) return "SyntaxError";
  if (typeof error === "object" && error !== null && "name" in error && error.name === "ZodError") return "ZodError";
  return "UnexpectedError";
}

export function classifyWithRules(ticket: TriageInput): Classification {
  const cleanTicket = safeTriageInput(ticket);
  const content = `${cleanTicket.subject}\n${cleanTicket.message}`.toLowerCase();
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

  const subject = cleanTicket.subject.trim();
  const subjectIsGeneric = /^(help|support|question|issue|problem|ticket|hello|hi)[.!?]*$/i.test(subject);
  const summarySource = (subjectIsGeneric || !subject ? cleanTicket.message : subject).replace(/\s+/g, " ").trim().slice(0, 250);
  const summary = summarySource
    ? `Customer reports: ${summarySource.replace(/[.!?]+$/, "")}.`.slice(0, 300)
    : "Customer submitted a support request.";

  return { category, priority, sentiment, summary };
}

export class TicketTriageService {
  constructor(
    private readonly providerFactory: ProviderFactory = createAiProvider,
    private readonly maxAttempts = env.AI_MAX_ATTEMPTS,
    private readonly fallbackClassifier: FallbackClassifier = classifyWithRules,
  ) {}

  fallbackAfterUnexpectedFailure(ticket: TriageInput): TicketTriageOutcome {
    return this.fallback(
      safeTriageInput(ticket),
      performance.now(),
      new AiProviderError("Unexpected triage failure", false, "provider_error"),
    );
  }

  async triage(ticket: TriageInput): Promise<TicketTriageOutcome> {
    const startedAt = performance.now();
    const analysisInput = safeTriageInput(ticket);
    let provider: AiProvider;
    let aiAttempts = 0;
    let successfulAiAttempts = 0;
    let failedAiAttempts = 0;
    let aiDurationMs = 0;

    try {
      provider = this.providerFactory();
    } catch (error) {
      return this.fallback(analysisInput, startedAt, error, undefined, undefined, aiAttempts, successfulAiAttempts, failedAiAttempts, null);
    }

    for (let attempt = 1; attempt <= this.maxAttempts; attempt += 1) {
      const attemptStartedAt = performance.now();
      try {
        aiAttempts += 1;
        const classification = parseProviderResult(await provider.classify(analysisInput));
        aiDurationMs += performance.now() - attemptStartedAt;
        successfulAiAttempts += 1;
        return {
          classification,
          predictionId: randomUUID(),
          provider: provider.name,
          status: "completed",
          durationMs: Math.round(performance.now() - startedAt),
          aiAttempts,
          successfulAiAttempts,
          failedAiAttempts,
          aiDurationMs: Math.round(aiDurationMs),
          model: provider.model ?? null,
          failureCategory: null,
          triagedAt: new Date(),
        };
      } catch (error) {
        aiDurationMs += performance.now() - attemptStartedAt;
        failedAiAttempts += 1;
        const retryable = error instanceof AiProviderError && error.retryable;
        console.warn("AI ticket triage attempt failed", {
          provider: provider.name,
          attempt,
          failureCategory: failureCategory(error),
          errorType: safeErrorType(error),
        });
        if (retryable && attempt < this.maxAttempts) {
          const retryAfterMs = error instanceof AiProviderError ? error.retryAfterMs : null;
          if (retryAfterMs !== null && retryAfterMs > MAX_RETRY_AFTER_WAIT_MS) {
            return this.fallback(analysisInput, startedAt, error, provider.name, provider.model, aiAttempts, successfulAiAttempts, failedAiAttempts, Math.round(aiDurationMs));
          }
          await wait(retryAfterMs ?? 100 * attempt);
          continue;
        }
        return this.fallback(analysisInput, startedAt, error, provider.name, provider.model, aiAttempts, successfulAiAttempts, failedAiAttempts, Math.round(aiDurationMs));
      }
    }

    return this.fallback(analysisInput, startedAt, undefined, provider.name, provider.model, aiAttempts, successfulAiAttempts, failedAiAttempts, Math.round(aiDurationMs));
  }

  private fallback(
    ticket: TriageInput,
    startedAt: number,
    error?: unknown,
    providerName?: string,
    model?: string,
    aiAttempts = 0,
    successfulAiAttempts = 0,
    failedAiAttempts = 0,
    aiDurationMs: number | null = null,
  ): TicketTriageOutcome {
    if (error) {
      console.warn("AI ticket triage using rule-based fallback", {
        provider: providerName ?? env.AI_PROVIDER,
        errorType: safeErrorType(error),
      });
    }
    let validated: TriageClassification;
    try {
      const category = this.fallbackClassifier(ticket);
      if (!TICKET_CATEGORIES.includes(category.category)) throw new Error("unsupported category");
      validated = triageResultSchema.parse(category);
    } catch {
      const attemptedProvider = providerName === "openai" || providerName === "gemini" ? providerName : null;
      throw new TriageFallbackError({
        provider: attemptedProvider,
        model: attemptedProvider ? model ?? null : null,
        aiAttempts,
        failedAiAttempts,
        failureCategory: "fallback_error",
        durationMs: Math.round(performance.now() - startedAt),
        failedAt: new Date(),
      });
    }
    return {
      classification: validated,
      predictionId: randomUUID(),
      provider: "rule_based",
      status: "fallback",
      durationMs: Math.round(performance.now() - startedAt),
      aiAttempts,
      successfulAiAttempts,
      failedAiAttempts,
      aiDurationMs,
      model: model ?? null,
      failureCategory: error ? failureCategory(error) : null,
      triagedAt: new Date(),
    };
  }
}
