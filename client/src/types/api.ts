export type UserRole = "admin" | "agent" | "customer";
export type TicketCategory = "billing" | "refund" | "delivery" | "account" | "technical" | "product_question" | "other";
export type TicketPriority = "low" | "medium" | "high" | "urgent";
export type TicketSentiment = "positive" | "neutral" | "negative" | "angry";
export type TicketStatus = "triaged" | "in_progress" | "resolved";
export type TriageProvider = "none" | "openai" | "gemini" | "rule_based";
export type TriageStatus = "pending" | "processing" | "completed" | "fallback" | "failed";
export type TriageFailureCategory = "configuration" | "authentication" | "rate_limit" | "timeout" | "network" | "invalid_response" | "provider_error";

export interface User {
  id: string;
  name: string;
  email: string;
  role: UserRole;
  isActive: boolean;
}

export interface Classification {
  category: TicketCategory;
  priority: TicketPriority;
  sentiment: TicketSentiment;
  summary: string;
}

export interface TriageRun {
  classification: Classification;
  provider: Exclude<TriageProvider, "none">;
  status: "completed" | "fallback";
  durationMs: number;
  aiAttempts: number;
  successfulAiAttempts: number;
  failedAiAttempts: number;
  aiDurationMs: number | null;
  model?: string | null;
  failureCategory?: TriageFailureCategory | null;
  triagedAt: string;
}

export interface TicketSummary {
  id: string;
  ticketId: string;
  customerName: string;
  customerEmail: string;
  subject: string;
  originalAiPrediction: Classification | null;
  currentClassification: Classification | null;
  triageProvider: TriageProvider;
  triageStatus: TriageStatus;
  triageDuration: number | null;
  triageModel?: string | null;
  triageFailureCategory?: TriageFailureCategory | null;
  triageRecoveryAttempts?: number;
  triagedAt: string | null;
  triageHistory: TriageRun[];
  status: TicketStatus;
  assignedAgent: null | { id: string; name?: string; email?: string; role?: UserRole };
  createdAt: string;
  updatedAt: string;
}

export interface TicketDetails extends TicketSummary {
  message: string;
}

export interface TicketStatusHistoryEntry {
  id: string;
  actor: { id: string; name: string; email: string; role: Extract<UserRole, "admin" | "agent"> };
  previousStatus: TicketStatus;
  newStatus: TicketStatus;
  source: "manual" | "system";
  createdAt: string;
}

export interface TicketNote {
  id: string;
  body: string;
  author: { id: string; name: string; role?: UserRole };
  createdAt: string;
}

export interface TicketCorrection {
  id: string;
  previousValues: Classification;
  correctedValues: Classification;
  correctedBy: { id: string; name?: string; email?: string; role?: UserRole };
  createdAt: string;
}

export interface TicketListResponse {
  tickets: TicketSummary[];
  pagination: { page: number; limit: number; total: number; totalPages: number };
}

export interface TicketQueueStatistics {
  total: number;
  byStatus: Record<TicketStatus, number>;
  byPriority: Record<TicketPriority, number>;
}

export interface AnalyticsResponse {
  aiConfiguration: { provider: string; configured: boolean };
  window: { period: AnalyticsPeriod; from: string | null; to: string; timeZone: "UTC" };
  tickets: {
    total: number;
    byCategory: Record<TicketCategory | "unclassified", number>;
    byPriority: Record<TicketPriority | "unclassified", number>;
    bySentiment: Record<TicketSentiment | "unclassified", number>;
    byStatus: Record<TicketStatus, number>;
    createdOverTime: Array<{ date: string; count: number }>;
    metricDefinitions: Record<string, string>;
  };
  aiPerformance: {
    totalTriageRuns: number;
    totalAiTriageAttempts: number;
    successfulAiTriageAttempts: number;
    failedAiTriageAttempts: number;
    failedTriageOperations: number;
    fallbackTriageCount: number;
    aiUnavailabilityRate: number;
    aiSuccessRate: number;
    fallbackRate: number;
    averageAiTriageDurationMs: number;
    aiDurationRunCount: number;
    averageOverallTriageDurationMs: number;
    metricDefinitions: Record<string, string>;
  };
  aiAccuracy: {
    ticketsWithHumanCorrections: number;
    correctionEvents: number;
    correctedByCategory: Record<TicketCategory, number>;
    correctedByPriority: Record<TicketPriority, number>;
    reviewedTickets: number;
    reviewedTicketsWithPrediction: number;
    correctedReviewedTickets: number;
    correctionRate: number;
    reviewedPredictionEvents: number;
    correctedPredictionEvents: number;
    comparableAiPredictionEvents: number;
    accurateAiPredictionEvents: number;
    unlinkedHistoricalReviewEvents: number;
    comparableAiReviewedTickets: number;
    accurateAiReviewedTickets: number;
    correctionBasedAccuracy: number;
    metricDefinitions: Record<string, string>;
  };
}

export type AnalyticsPeriod = "7d" | "30d" | "90d" | "all";

export interface AgentListResponse {
  agents: User[];
  pagination: { page: number; limit: number; total: number; totalPages: number };
}

export interface CustomerTicket {
  id: string;
  ticketId: string;
  subject: string;
  message?: string;
  currentClassification: Classification | null;
  status: TicketStatus;
  createdAt: string;
  updatedAt: string;
}

export interface CustomerTicketListResponse {
  tickets: CustomerTicket[];
  pagination: { page: number; limit: number; total: number; totalPages: number };
}
