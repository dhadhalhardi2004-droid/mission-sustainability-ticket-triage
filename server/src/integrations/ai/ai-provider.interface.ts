import type { TriageProvider } from "../../types/domain.js";

export interface TriageInput {
  subject: string;
  message: string;
}

export interface AiProvider {
  readonly name: Exclude<TriageProvider, "none" | "rule_based">;
  readonly model?: string;
  classify(input: TriageInput): Promise<unknown>;
}
