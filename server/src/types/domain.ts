import type { Types } from "mongoose";
import type {
  TICKET_CATEGORIES,
  TICKET_PRIORITIES,
  TICKET_SENTIMENTS,
  TICKET_STATUSES,
  TRIAGE_PROVIDERS,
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

export interface Classification {
  category: TicketCategory;
  priority: TicketPriority;
  sentiment: TicketSentiment;
  summary: string;
}

export interface ITriageRun {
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

export interface IUser {
  name: string;
  email: string;
  passwordHash: string;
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
  status: TicketStatus;
  assignedAgent: Types.ObjectId | null;
  triagedAt: Date | null;
  triageHistory: ITriageRun[];
  createdAt?: Date;
  updatedAt?: Date;
}

export interface ITicketCorrection {
  ticket: Types.ObjectId;
  correctedBy: Types.ObjectId;
  previousValues: Classification;
  correctedValues: Classification;
  createdAt?: Date;
  updatedAt?: Date;
}

export interface ITicketReview {
  ticket: Types.ObjectId;
  reviewedBy: Types.ObjectId;
  reviewedClassification: Classification;
  createdAt?: Date;
  updatedAt?: Date;
}
