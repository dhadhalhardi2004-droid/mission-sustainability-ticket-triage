import type { TicketDocument } from "../models/ticket.model.js";
import { TicketModel } from "../models/ticket.model.js";
import type { TicketTriageOutcome } from "../services/ticket-triage.service.js";
import { Types, type ClientSession } from "mongoose";
import type { Classification, ITicket, ITriageRun, ITriageFailureAttempt, TicketPriority, TicketStatus, TriageFailureCategory } from "../types/domain.js";
import { TICKET_PRIORITIES, TICKET_STATUSES } from "../constants/ticket.js";


export interface TicketListQuery {
  page: number;
  limit: number;
  search?: string;
  category?: Classification["category"];
  priority?: Classification["priority"];
  status?: TicketStatus;
  sort: "asc" | "desc";
}

export interface TicketListResult {
  tickets: TicketDocument[];
  total: number;
}

export interface TicketQueueStatistics {
  total: number;
  byStatus: Record<TicketStatus, number>;
  byPriority: Record<TicketPriority, number>;
}

export interface TicketRepository {
  create(input: Pick<ITicket, "ticketId" | "customerName" | "customerEmail" | "subject" | "message"> & { customerUser?: Types.ObjectId }): Promise<TicketDocument>;
  findByTicketId(ticketId: string): Promise<TicketDocument | null>;
  findById(id: string): Promise<TicketDocument | null>;
  claimTriageTicket(options: { now: Date; leaseUntil: Date; leaseToken: string; id?: string; maxAttempts: number }): Promise<TicketDocument | null>;
  failExhaustedTriageClaims(now: Date, maxAttempts: number): Promise<void>;
  completeInitialTriage(id: string, leaseToken: string, outcome: TicketTriageOutcome): Promise<TicketDocument | null>;
  failTriageClaim(id: string, leaseToken: string, failureCategory: TriageFailureCategory, retryAt: Date | null, failureAttempt?: ITriageFailureAttempt): Promise<TicketDocument | null>;
  resetFailedTriage(id: string, now: Date): Promise<boolean>;
  list(query: TicketListQuery): Promise<TicketListResult>;
  statistics(): Promise<TicketQueueStatistics>;
  findPopulatedById(id: string): Promise<TicketDocument | null>;
  findByIdInSession(id: string, session: ClientSession): Promise<TicketDocument | null>;
  saveClassification(ticket: TicketDocument, classification: Classification, session: ClientSession): Promise<void>;
  setStatusInSession(id: string, expectedStatus: TicketStatus, status: TicketStatus, session: ClientSession): Promise<TicketDocument | null>;
  saveRetriage(id: string, outcome: TicketTriageOutcome): Promise<TicketDocument | null>;
  recordRetriageFailure(id: string, failureAttempt: ITriageFailureAttempt): Promise<TicketDocument | null>;
  listByCustomer(customerUser: string, customerEmail: string, page: number, limit: number): Promise<TicketListResult>;
  findOwnedById(id: string, customerUser: string, customerEmail: string): Promise<TicketDocument | null>;
}

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

export class MongooseTicketRepository implements TicketRepository {
  create(input: Pick<ITicket, "ticketId" | "customerName" | "customerEmail" | "subject" | "message"> & { customerUser?: Types.ObjectId }): Promise<TicketDocument> {
    return TicketModel.create(input);
  }

  findByTicketId(ticketId: string): Promise<TicketDocument | null> {
    return TicketModel.findOne({ ticketId }).exec();
  }

  findById(id: string): Promise<TicketDocument | null> {
    return TicketModel.findById(id).exec();
  }

  claimTriageTicket(options: { now: Date; leaseUntil: Date; leaseToken: string; id?: string; maxAttempts: number }): Promise<TicketDocument | null> {
    const eligibility = {
      originalAiPrediction: null,
      triageRecoveryAttempts: { $lt: options.maxAttempts },
      $or: [
        { triageStatus: "pending", $or: [{ triageRetryAt: { $lte: options.now } }, { triageRetryAt: { $exists: false } }, { triageRetryAt: null }] },
        { triageStatus: "failed", triageRetryAt: { $lte: options.now } },
        { triageStatus: "processing", triageLeaseUntil: { $lte: options.now } },
      ],
      ...(options.id ? { _id: new Types.ObjectId(options.id) } : {}),
    };
    return TicketModel.findOneAndUpdate(eligibility as never, {
      $set: { triageStatus: "processing", triageLeaseToken: options.leaseToken, triageLeaseUntil: options.leaseUntil },
      $inc: { triageRecoveryAttempts: 1 },
    }, { returnDocument: "after", sort: { createdAt: 1 }, runValidators: true }).select("+triageLeaseToken").exec() as unknown as Promise<TicketDocument | null>;
  }

  async failExhaustedTriageClaims(now: Date, maxAttempts: number): Promise<void> {
    await TicketModel.updateMany(
      { originalAiPrediction: null, triageStatus: "processing", triageLeaseUntil: { $lte: now }, triageRecoveryAttempts: { $gte: maxAttempts } },
      {
        $set: { triageStatus: "failed", triageFailureCategory: "provider_error", triageRetryAt: null },
        $unset: { triageLeaseToken: 1, triageLeaseUntil: 1 },
      },
      { runValidators: true },
    ).exec();
  }

  completeInitialTriage(id: string, leaseToken: string, outcome: TicketTriageOutcome): Promise<TicketDocument | null> {
    return TicketModel.findOneAndUpdate(
      { _id: id, triageStatus: "processing", triageLeaseToken: leaseToken, originalAiPrediction: null },
      {
        $set: {
          originalAiPrediction: outcome.classification,
          currentClassification: outcome.classification,
          triageProvider: outcome.provider,
          triageStatus: outcome.status,
          triageDuration: outcome.durationMs,
          triageModel: outcome.model,
          triageFailureCategory: outcome.failureCategory,
          triagedAt: outcome.triagedAt,
          triageRetryAt: null,
        },
        $unset: { triageLeaseToken: 1, triageLeaseUntil: 1 },
        $push: {
          triageHistory: {
            predictionId: outcome.predictionId,
            classification: outcome.classification,
            provider: outcome.provider,
            status: outcome.status,
            durationMs: outcome.durationMs,
            aiAttempts: outcome.aiAttempts,
            successfulAiAttempts: outcome.successfulAiAttempts,
            failedAiAttempts: outcome.failedAiAttempts,
            aiDurationMs: outcome.aiDurationMs,
            model: outcome.model,
            failureCategory: outcome.failureCategory,
            triagedAt: outcome.triagedAt,
          } satisfies ITriageRun,
        },
      },
      { returnDocument: "after", runValidators: true },
    ).exec();
  }

  failTriageClaim(id: string, leaseToken: string, failureCategory: TriageFailureCategory, retryAt: Date | null, failureAttempt?: ITriageFailureAttempt): Promise<TicketDocument | null> {
    return TicketModel.findOneAndUpdate(
      { _id: id, triageStatus: "processing", triageLeaseToken: leaseToken, originalAiPrediction: null },
      {
        $set: { triageStatus: retryAt ? "pending" : "failed", triageFailureCategory: failureCategory, triageRetryAt: retryAt },
        $unset: { triageLeaseToken: 1, triageLeaseUntil: 1 },
        ...(failureAttempt ? { $push: { triageFailureHistory: failureAttempt } } : {}),
      },
      { returnDocument: "after", runValidators: true },
    ).exec();
  }

  async resetFailedTriage(id: string, now: Date): Promise<boolean> {
    const result = await TicketModel.updateOne(
      { _id: id, originalAiPrediction: null, triageStatus: "failed" },
      { $set: { triageStatus: "pending", triageRetryAt: now, triageRecoveryAttempts: 0, triageFailureCategory: null } },
      { runValidators: true },
    ).exec();
    return result.modifiedCount === 1;
  }

  async list(query: TicketListQuery): Promise<TicketListResult> {
    const filter: Record<string, unknown> = {};
    if (query.category) filter["currentClassification.category"] = query.category;
    if (query.priority) filter["currentClassification.priority"] = query.priority;
    if (query.status) filter.status = query.status;
    if (query.search) {
      const pattern = new RegExp(escapeRegex(query.search), "i");
      filter.$or = [
        { ticketId: pattern },
        { customerName: pattern },
        { customerEmail: pattern },
        { subject: pattern },
      ];
    }
    const sortDirection = query.sort === "asc" ? 1 : -1;
    const [tickets, total] = await Promise.all([
      TicketModel.find(filter as never)
        .sort({ createdAt: sortDirection, _id: sortDirection })
        .skip((query.page - 1) * query.limit)
        .limit(query.limit)
        .select("ticketId customerName customerEmail subject originalAiPrediction currentClassification triageProvider triageStatus triageDuration triageModel triageFailureCategory triageFailureHistory triagedAt triageHistory status assignedAgent createdAt updatedAt")
        .populate({ path: "assignedAgent", select: "name email role" })
        .exec(),
      TicketModel.countDocuments(filter as never).exec(),
    ]);
    return { tickets: tickets as TicketDocument[], total };
  }

  async statistics(): Promise<TicketQueueStatistics> {
    const [result] = await TicketModel.aggregate<{
      total: Array<{ count: number }>;
      byStatus: Array<{ _id: string; count: number }>;
      byPriority: Array<{ _id: string; count: number }>;
    }>([
      {
        $facet: {
          total: [{ $count: "count" }],
          byStatus: [{ $group: { _id: "$status", count: { $sum: 1 } } }],
          byPriority: [{ $group: { _id: { $ifNull: ["$currentClassification.priority", "unclassified"] }, count: { $sum: 1 } } }],
        },
      },
    ]).exec();
    const byStatus = Object.fromEntries(TICKET_STATUSES.map((status) => [status, 0])) as Record<TicketStatus, number>;
    const byPriority = Object.fromEntries(TICKET_PRIORITIES.map((priority) => [priority, 0])) as Record<TicketPriority, number>;
    for (const row of result?.byStatus ?? []) {
      if (row._id in byStatus) byStatus[row._id as TicketStatus] = row.count;
    }
    for (const row of result?.byPriority ?? []) {
      if (row._id in byPriority) byPriority[row._id as TicketPriority] = row.count;
    }
    return { total: result?.total[0]?.count ?? 0, byStatus, byPriority };
  }

  findPopulatedById(id: string): Promise<TicketDocument | null> {
    return TicketModel.findById(id)
      .select("ticketId customerName customerEmail subject message originalAiPrediction currentClassification triageProvider triageStatus triageDuration triageModel triageFailureCategory triageFailureHistory triagedAt triageHistory status assignedAgent createdAt updatedAt")
      .populate({ path: "assignedAgent", select: "name email role" })
      .exec() as unknown as Promise<TicketDocument | null>;
  }

  findByIdInSession(id: string, session: ClientSession): Promise<TicketDocument | null> {
    return TicketModel.findById(id).session(session).exec();
  }

  async saveClassification(ticket: TicketDocument, classification: Classification, session: ClientSession): Promise<void> {
    ticket.currentClassification = classification;
    await ticket.save({ session });
  }

  setStatusInSession(id: string, expectedStatus: TicketStatus, status: TicketStatus, session: ClientSession): Promise<TicketDocument | null> {
    return TicketModel.findOneAndUpdate(
      { _id: id, status: expectedStatus },
      { $set: { status } },
      { returnDocument: "after", runValidators: true, session },
    ).exec();
  }

  saveRetriage(id: string, outcome: TicketTriageOutcome): Promise<TicketDocument | null> {
    return TicketModel.findByIdAndUpdate(id, {
      $set: {
        currentClassification: outcome.classification,
        triageProvider: outcome.provider,
        triageStatus: outcome.status,
        triageDuration: outcome.durationMs,
        triageModel: outcome.model,
        triageFailureCategory: outcome.failureCategory,
        triagedAt: outcome.triagedAt,
      },
      $push: {
        triageHistory: {
          predictionId: outcome.predictionId,
          classification: outcome.classification,
          provider: outcome.provider,
          status: outcome.status,
          durationMs: outcome.durationMs,
            aiAttempts: outcome.aiAttempts,
            successfulAiAttempts: outcome.successfulAiAttempts,
            failedAiAttempts: outcome.failedAiAttempts,
            aiDurationMs: outcome.aiDurationMs,
            model: outcome.model,
            failureCategory: outcome.failureCategory,
          triagedAt: outcome.triagedAt,
        },
      },
    }, { returnDocument: "after", runValidators: true }).exec();
  }

  recordRetriageFailure(id: string, failureAttempt: ITriageFailureAttempt): Promise<TicketDocument | null> {
    return TicketModel.findByIdAndUpdate(id, {
      $set: { triageStatus: "failed", triageFailureCategory: failureAttempt.failureCategory },
      $push: { triageFailureHistory: failureAttempt },
    }, { returnDocument: "after", runValidators: true }).exec();
  }

  async listByCustomer(customerUser: string, customerEmail: string, page: number, limit: number): Promise<TicketListResult> {
    const filter = { $or: [{ customerUser: new Types.ObjectId(customerUser) }, { customerEmail: customerEmail.trim().toLowerCase() }] };
    const [tickets, total] = await Promise.all([
      TicketModel.find(filter)
        .sort({ createdAt: -1, _id: -1 })
        .skip((page - 1) * limit)
        .limit(limit)
        .select("ticketId subject message currentClassification status createdAt updatedAt")
        .exec(),
      TicketModel.countDocuments(filter).exec(),
    ]);
    return { tickets: tickets as TicketDocument[], total };
  }

  findOwnedById(id: string, customerUser: string, customerEmail: string): Promise<TicketDocument | null> {
    return TicketModel.findOne({
      _id: id,
      $or: [{ customerUser }, { customerEmail: customerEmail.trim().toLowerCase() }],
    })
      .select("ticketId customerName customerEmail subject message currentClassification status createdAt updatedAt")
      .exec();
  }
}
