import type { TriageFailureCategory } from "../../types/domain.js";

export class AiProviderError extends Error {
  constructor(
    message: string,
    public readonly retryable: boolean,
    public readonly failureCategory: TriageFailureCategory = "provider_error",
    public readonly retryAfterMs: number | null = null,
  ) {
    super(message);
    this.name = "AiProviderError";
  }
}
