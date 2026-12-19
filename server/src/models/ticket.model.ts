import { model, Schema, type HydratedDocument } from "mongoose";
import { TICKET_STATUSES, TRIAGE_FAILURE_CATEGORIES, TRIAGE_PROVIDERS, TRIAGE_STATUSES } from "../constants/ticket.js";
import { classificationSchema } from "./classification.schema.js";
import type { ITicket, ITriageRun, ITriageFailureAttempt } from "../types/domain.js";

const triageRunSchema = new Schema<ITriageRun>({
  predictionId: { type: String, trim: true, minlength: 36, maxlength: 36 },
  classification: { type: classificationSchema, required: true },
  provider: { type: String, enum: TRIAGE_PROVIDERS.filter((provider) => provider !== "none"), required: true },
  status: { type: String, enum: ["completed", "fallback"], required: true },
  durationMs: { type: Number, min: 0, required: true },
  aiAttempts: { type: Number, min: 0, required: true, default: 0 },
  successfulAiAttempts: { type: Number, min: 0, required: true, default: 0 },
  failedAiAttempts: { type: Number, min: 0, required: true, default: 0 },
  aiDurationMs: { type: Number, min: 0, default: null },
  model: { type: String, trim: true, maxlength: 100, default: null },
  failureCategory: { type: String, enum: TRIAGE_FAILURE_CATEGORIES, default: null },
  triagedAt: { type: Date, required: true },
}, { _id: false, strict: "throw" });

const triageFailureAttemptSchema = new Schema<ITriageFailureAttempt>({
  provider: { type: String, enum: ["openai", "gemini", null], default: null },
  model: { type: String, trim: true, maxlength: 100, default: null },
  aiAttempts: { type: Number, min: 0, required: true },
  failedAiAttempts: { type: Number, min: 0, required: true },
  failureCategory: { type: String, enum: TRIAGE_FAILURE_CATEGORIES, required: true },
  durationMs: { type: Number, min: 0, required: true },
  failedAt: { type: Date, required: true },
}, { _id: false, strict: "throw" });

const ticketSchema = new Schema<ITicket>(
  {
    ticketId: { type: String, required: true, trim: true, minlength: 6, maxlength: 32 },
    customerName: { type: String, required: true, trim: true, minlength: 1, maxlength: 120 },
    customerEmail: {
      type: String,
      required: true,
      trim: true,
      lowercase: true,
      maxlength: 254,
      match: /^[^\s@]+@[^\s@]+\.[^\s@]+$/,
    },
    subject: { type: String, required: true, trim: true, minlength: 1, maxlength: 200 },
    message: { type: String, required: true, trim: true, minlength: 1, maxlength: 10000 },
    originalAiPrediction: { type: classificationSchema, default: null },
    currentClassification: { type: classificationSchema, default: null },
    triageProvider: { type: String, enum: TRIAGE_PROVIDERS, required: true, default: "none" },
    triageStatus: { type: String, enum: TRIAGE_STATUSES, required: true, default: "pending" },
    triageDuration: { type: Number, min: 0, default: null },
    triageModel: { type: String, trim: true, maxlength: 100, default: null },
    triageFailureCategory: { type: String, enum: TRIAGE_FAILURE_CATEGORIES, default: null },
    triageRecoveryAttempts: { type: Number, min: 0, required: true, default: 0 },
    triageFailureHistory: { type: [triageFailureAttemptSchema], default: [] },
    triageRetryAt: { type: Date, default: Date.now },
    triageLeaseToken: { type: String, select: false, default: null },
    triageLeaseUntil: { type: Date, select: false, default: null },
    triagedAt: { type: Date, default: null },
    triageHistory: { type: [triageRunSchema], default: [] },
    status: { type: String, enum: TICKET_STATUSES, required: true, default: "triaged" },
    assignedAgent: { type: Schema.Types.ObjectId, ref: "User", default: null },
    customerUser: { type: Schema.Types.ObjectId, ref: "User", default: null, index: true },
  },
  { timestamps: true, strict: "throw", versionKey: false },
);

ticketSchema.index({ ticketId: 1 }, { unique: true, name: "ticket_id_unique" });
ticketSchema.index({ createdAt: -1 }, { name: "ticket_created" });
ticketSchema.index({ "triageHistory.triagedAt": -1 }, { name: "ticket_triage_history_time" });
ticketSchema.index({ "triageFailureHistory.failedAt": -1 }, { name: "ticket_triage_failure_history_time" });
ticketSchema.index({ triageStatus: 1, triageRetryAt: 1, createdAt: 1 }, { name: "ticket_triage_retry_queue" });
ticketSchema.index({ triageStatus: 1, triageLeaseUntil: 1, triageRecoveryAttempts: 1 }, { name: "ticket_triage_expired_lease" });
ticketSchema.index({ "currentClassification.category": 1, createdAt: -1 }, { name: "ticket_category_created" });
ticketSchema.index({ "currentClassification.priority": 1, createdAt: -1 }, { name: "ticket_priority_created" });
ticketSchema.index({ status: 1, createdAt: -1 }, { name: "ticket_status_created" });
ticketSchema.index({ customerEmail: 1, createdAt: -1 }, { name: "ticket_customer_email_created" });
ticketSchema.index({ assignedAgent: 1, status: 1, createdAt: -1 }, { name: "ticket_agent_status_created" });
ticketSchema.index(
  { "currentClassification.category": 1, "currentClassification.priority": 1, status: 1, createdAt: -1 },
  { name: "ticket_filter_queue" },
);

export const TicketModel = model("Ticket", ticketSchema);
export type TicketDocument = HydratedDocument<ITicket>;
