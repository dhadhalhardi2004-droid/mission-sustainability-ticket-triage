import type { Types } from "mongoose";
import type {
  TICKET_CATEGORIES,
  TICKET_PRIORITIES,
  TICKET_SENTIMENTS,
  TICKET_STATUSES,
  TRIAGE_PROVIDERS,
  TRIAGE_FAILURE_CATEGORIES,
  TRIAGE_STATUSES,
} from "../constants/ticket.js";
import type { USER_ROLES } from "../constants/user.js";

export type UserRole = (typeof USER_ROLES)[number];
export type TicketCategory = (typeof TICKET_CATEGORIES)[number];
export type TicketPriority = (typeof TICKET_PRIORITIES)[number];
export type TicketSentiment = (typeof TICKET_SENTIMENTS)[number];
export type TicketStatus = (typeof TICKET_STATUSES)[number];
export type TriageProvider = (typeof TRIAGE_PROVIDERS)[number];
export type TriageStatus = (typeof TRIAGE_STATUSES)[number];
export type TriageFailureCategory = (typeof TRIAGE_FAILURE_CATEGORIES)[number];

export interface Classification {
  category: TicketCategory;
  priority: TicketPriority;
  sentiment: TicketSentiment;
  summary: string;
}

export interface ITriageRun {
  /** Stable identifier for this prediction event; absent on legacy history entries. */
  predictionId?: string;
  classification: Classification;
  provider: Exclude<TriageProvider, "none">;
  status: Extract<TriageStatus, "completed" | "fallback">;
  durationMs: number;
  aiAttempts: number;
  successfulAiAttempts: number;
  failedAiAttempts: number;
  aiDurationMs: number | null;
  model?: string | null;
  failureCategory?: TriageFailureCategory | null;
  triagedAt: Date;
}

export interface ITriageFailureAttempt {
  provider: Exclude<TriageProvider, "none" | "rule_based"> | null;
  model: string | null;
  aiAttempts: number;
  failedAiAttempts: number;
  failureCategory: TriageFailureCategory;
  durationMs: number;
  failedAt: Date;
}

export interface IUser {
  name: string;
  email: string;
  passwordHash?: string;
  googleSubject?: string;
  role: UserRole;
  isActive: boolean;
  createdAt?: Date;
  updatedAt?: Date;
}

export interface ITicket {
  ticketId: string;
  customerName: string;
  customerEmail: string;
  subject: string;
  message: string;
  originalAiPrediction: Classification | null;
  currentClassification: Classification | null;
  triageProvider: TriageProvider;
  triageStatus: TriageStatus;
  triageDuration: number | null;
  triageModel?: string | null;
  triageFailureCategory?: TriageFailureCategory | null;
  triageRecoveryAttempts: number;
  triageFailureHistory?: ITriageFailureAttempt[];
  triageRetryAt: Date | null;
  triageLeaseToken?: string | null;
  triageLeaseUntil?: Date | null;
  status: TicketStatus;
  assignedAgent: Types.ObjectId | null;
  customerUser: Types.ObjectId | null;
  triagedAt: Date | null;
  triageHistory: ITriageRun[];
  createdAt?: Date;
  updatedAt?: Date;
}

export interface ITicketCorrection {
  ticket: Types.ObjectId;
  correctedBy: Types.ObjectId;
  /** Prediction event being corrected; absent on legacy correction records. */
  predictionId?: string;
  previousValues: Classification;
  correctedValues: Classification;
  createdAt?: Date;
  updatedAt?: Date;
}

export type TicketStatusChangeSource = "manual" | "system";

export interface ITicketStatusHistory {
  ticket: Types.ObjectId;
  actorId: Types.ObjectId;
  actorName: string;
  actorEmail: string;
  actorRole: Extract<UserRole, "admin" | "agent">;
  previousStatus: TicketStatus;
  newStatus: TicketStatus;
  source: TicketStatusChangeSource;
  createdAt?: Date;
  updatedAt?: Date;
}

export interface ITicketReview {
  ticket: Types.ObjectId;
  reviewedBy: Types.ObjectId;
  /** Prediction event being reviewed; absent on legacy review records. */
  predictionId?: string;
  /** Explicit action semantics; absent on legacy review records. */
  wasCorrection?: boolean;
  reviewedClassification: Classification;
  createdAt?: Date;
  updatedAt?: Date;
}

export interface ITicketNote {
  ticket: Types.ObjectId;
  author: Types.ObjectId;
  body: string;
  createdAt?: Date;
  updatedAt?: Date;
}
