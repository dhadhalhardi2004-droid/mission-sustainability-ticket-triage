export const TICKET_CATEGORIES = [
  "billing",
  "refund",
  "delivery",
  "account",
  "technical",
  "product_question",
  "other",
] as const;

export const TICKET_PRIORITIES = ["low", "medium", "high", "urgent"] as const;
export const TICKET_SENTIMENTS = ["positive", "neutral", "negative", "angry"] as const;
export const TICKET_STATUSES = ["triaged", "in_progress", "resolved"] as const;
export const TRIAGE_PROVIDERS = ["none", "openai", "gemini", "rule_based"] as const;
export const TRIAGE_STATUSES = ["pending", "processing", "completed", "fallback", "failed"] as const;
export const TRIAGE_FAILURE_CATEGORIES = ["configuration", "authentication", "rate_limit", "timeout", "network", "invalid_response", "provider_error", "fallback_error"] as const;
