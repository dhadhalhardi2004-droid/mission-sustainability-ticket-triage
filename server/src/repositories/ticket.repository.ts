import type { TicketDocument } from "../models/ticket.model.js";
import { TicketModel } from "../models/ticket.model.js";
import type { TicketTriageOutcome } from "../services/ticket-triage.service.js";
import type { ClientSession, FilterQuery } from "mongoose";
import type { Classification, ITicket, ITriageRun, TicketPriority, TicketStatus } from "../types/domain.js";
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
  create(input: Pick<ITicket, "ticketId" | "customerName" | "customerEmail" | "subject" | "message">): Promise<TicketDocument>;
  findByTicketId(ticketId: string): Promise<TicketDocument | null>;
  findById(id: string): Promise<TicketDocument | null>;
  saveInitialTriage(id: string, outcome: TicketTriageOutcome): Promise<TicketDocument | null>;
  list(query: TicketListQuery): Promise<TicketListResult>;
  statistics(): Promise<TicketQueueStatistics>;
  findPopulatedById(id: string): Promise<TicketDocument | null>;
  findByIdInSession(id: string, session: ClientSession): Promise<TicketDocument | null>;
  saveClassification(ticket: TicketDocument, classification: Classification, session: ClientSession): Promise<void>;
  saveStatus(ticket: TicketDocument, status: TicketStatus): Promise<TicketDocument>;
  saveRetriage(id: string, outcome: TicketTriageOutcome): Promise<TicketDocument | null>;
}

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

export class MongooseTicketRepository implements TicketRepository {
  create(input: Pick<ITicket, "ticketId" | "customerName" | "customerEmail" | "subject" | "message">): Promise<TicketDocument> {
    return TicketModel.create(input);
  }

  findByTicketId(ticketId: string): Promise<TicketDocument | null> {
    return TicketModel.findOne({ ticketId }).exec();
  }

  findById(id: string): Promise<TicketDocument | null> {
    return TicketModel.findById(id).exec();
  }

  saveInitialTriage(id: string, outcome: TicketTriageOutcome): Promise<TicketDocument | null> {
    return TicketModel.findOneAndUpdate(
      { _id: id, originalAiPrediction: null },
      {
        $set: {
          originalAiPrediction: outcome.classification,
          currentClassification: outcome.classification,
          triageProvider: outcome.provider,
          triageStatus: outcome.status,
          triageDuration: outcome.durationMs,
          triagedAt: outcome.triagedAt,
        },
        $push: {
          triageHistory: {
            classification: outcome.classification,
            provider: outcome.provider,
            status: outcome.status,
            durationMs: outcome.durationMs,
            aiAttempts: outcome.aiAttempts,
            successfulAiAttempts: outcome.successfulAiAttempts,
            failedAiAttempts: outcome.failedAiAttempts,
            aiDurationMs: outcome.aiDurationMs,
            triagedAt: outcome.triagedAt,
          } satisfies ITriageRun,
        },
      },
      { new: true, runValidators: true },
    ).exec();
  }

  async list(query: TicketListQuery): Promise<TicketListResult> {
    const filter: FilterQuery<ITicket> = {};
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
      TicketModel.find(filter)
        .sort({ createdAt: sortDirection, _id: sortDirection })
        .skip((query.page - 1) * query.limit)
        .limit(query.limit)
        .select("ticketId customerName customerEmail subject originalAiPrediction currentClassification triageProvider triageStatus triageDuration triagedAt triageHistory status assignedAgent createdAt updatedAt")
        .populate({ path: "assignedAgent", select: "name email role" })
        .exec(),
      TicketModel.countDocuments(filter).exec(),
    ]);
    return { tickets, total };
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
      .select("ticketId customerName customerEmail subject message originalAiPrediction currentClassification triageProvider triageStatus triageDuration triagedAt triageHistory status assignedAgent createdAt updatedAt")
      .populate({ path: "assignedAgent", select: "name email role" })
      .exec();
  }

  findByIdInSession(id: string, session: ClientSession): Promise<TicketDocument | null> {
    return TicketModel.findById(id).session(session).exec();
  }

  async saveClassification(ticket: TicketDocument, classification: Classification, session: ClientSession): Promise<void> {
    ticket.currentClassification = classification;
    await ticket.save({ session });
  }

  saveStatus(ticket: TicketDocument, status: TicketStatus): Promise<TicketDocument> {
    ticket.status = status;
    return ticket.save();
  }

  saveRetriage(id: string, outcome: TicketTriageOutcome): Promise<TicketDocument | null> {
    return TicketModel.findByIdAndUpdate(id, {
      $set: {
        currentClassification: outcome.classification,
        triageProvider: outcome.provider,
        triageStatus: outcome.status,
        triageDuration: outcome.durationMs,
        triagedAt: outcome.triagedAt,
      },
      $push: {
        triageHistory: {
          classification: outcome.classification,
          provider: outcome.provider,
          status: outcome.status,
          durationMs: outcome.durationMs,
            aiAttempts: outcome.aiAttempts,
            successfulAiAttempts: outcome.successfulAiAttempts,
            failedAiAttempts: outcome.failedAiAttempts,
            aiDurationMs: outcome.aiDurationMs,
          triagedAt: outcome.triagedAt,
        },
      },
    }, { new: true, runValidators: true }).exec();
  }
}
