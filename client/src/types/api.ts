export type UserRole = "admin" | "agent";
export type TicketCategory = "billing" | "refund" | "delivery" | "account" | "technical" | "product_question" | "other";
export type TicketPriority = "low" | "medium" | "high" | "urgent";
export type TicketSentiment = "positive" | "neutral" | "negative" | "angry";
export type TicketStatus = "triaged" | "in_progress" | "resolved";
export type TriageProvider = "none" | "openai" | "rule_based";
export type TriageStatus = "pending" | "processing" | "completed" | "fallback" | "failed";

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
  window: { period: AnalyticsPeriod; from: string | null; to: string; timeZone: "UTC" };
  tickets: {
    total: number;
    byCategory: Record<TicketCategory | "unclassified", number>;
    byPriority: Record<TicketPriority | "unclassified", number>;
    byStatus: Record<TicketStatus, number>;
    createdOverTime: Array<{ date: string; count: number }>;
  };
  aiPerformance: {
    totalTriageRuns: number;
    totalAiTriageAttempts: number;
    successfulAiTriageAttempts: number;
    failedAiTriageAttempts: number;
    fallbackTriageCount: number;
    aiUnavailabilityRate: number;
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
