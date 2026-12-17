import mongoose from "mongoose";
import type { TicketDocument } from "../models/ticket.model.js";
import { MongooseTicketCorrectionRepository, type TicketCorrectionRepository } from "../repositories/ticket-correction.repository.js";
import { MongooseTicketReviewRepository, type TicketReviewRepository } from "../repositories/ticket-review.repository.js";
import { MongooseTicketRepository, type TicketListQuery, type TicketListResult, type TicketQueueStatistics, type TicketRepository } from "../repositories/ticket.repository.js";
import type { Classification, TicketStatus } from "../types/domain.js";
import type { ClassificationCorrection } from "../validators/ticket.validator.js";
import { HttpError } from "../utils/http-error.js";
import { TicketTriageService } from "./ticket-triage.service.js";

const allowedTransitions: Record<TicketStatus, readonly TicketStatus[]> = {
  triaged: ["in_progress", "resolved"],
  in_progress: ["triaged", "resolved"],
  resolved: ["in_progress"],
};

function classificationMatches(first: Classification, second: Classification): boolean {
  return first.category === second.category
    && first.priority === second.priority
    && first.sentiment === second.sentiment
    && first.summary === second.summary;
}

export class TicketManagementService {
  constructor(
    private readonly tickets: TicketRepository = new MongooseTicketRepository(),
    private readonly corrections: TicketCorrectionRepository = new MongooseTicketCorrectionRepository(),
    private readonly triage = new TicketTriageService(),
    private readonly reviews: TicketReviewRepository = new MongooseTicketReviewRepository(),
  ) {}

  list(query: TicketListQuery): Promise<TicketListResult> {
    return this.tickets.list(query);
  }

  statistics(): Promise<TicketQueueStatistics> {
    return this.tickets.statistics();
  }

  async get(id: string): Promise<{ ticket: TicketDocument; corrections: Awaited<ReturnType<TicketCorrectionRepository["findPopulatedByTicket"]>> }> {
    const ticket = await this.tickets.findPopulatedById(id);
    if (!ticket) throw new HttpError(404, "TICKET_NOT_FOUND", "Ticket was not found");
    const corrections = await this.corrections.findPopulatedByTicket(ticket._id);
    return { ticket, corrections };
  }

  async correct(id: string, changes: ClassificationCorrection, actorId: string): Promise<{ ticket: TicketDocument; changed: boolean }> {
    const session = await mongoose.startSession();
    let result: { ticket: TicketDocument; changed: boolean } | undefined;
    try {
      await session.withTransaction(async () => {
        const ticket = await this.tickets.findByIdInSession(id, session);
        if (!ticket) throw new HttpError(404, "TICKET_NOT_FOUND", "Ticket was not found");
        if (!ticket.currentClassification) {
          throw new HttpError(409, "CLASSIFICATION_UNAVAILABLE", "Ticket has no classification to correct");
        }
        const correctedValues: Classification = {
          category: changes.category ?? ticket.currentClassification.category,
          priority: changes.priority ?? ticket.currentClassification.priority,
          sentiment: changes.sentiment ?? ticket.currentClassification.sentiment,
          summary: changes.summary ?? ticket.currentClassification.summary,
        };
        if (classificationMatches(ticket.currentClassification, correctedValues)) {
          await this.reviews.createInSession({
            ticket: ticket._id,
            reviewedBy: new mongoose.Types.ObjectId(actorId),
            reviewedClassification: correctedValues,
          }, session);
          result = { ticket, changed: false };
          return;
        }
        const previousValues = {
          category: ticket.currentClassification.category,
          priority: ticket.currentClassification.priority,
          sentiment: ticket.currentClassification.sentiment,
          summary: ticket.currentClassification.summary,
        };
        await this.tickets.saveClassification(ticket, correctedValues, session);
        await this.corrections.createInSession({
          ticket: ticket._id,
          correctedBy: new mongoose.Types.ObjectId(actorId),
          previousValues,
          correctedValues,
        }, session);
        await this.reviews.createInSession({
          ticket: ticket._id,
          reviewedBy: new mongoose.Types.ObjectId(actorId),
          reviewedClassification: correctedValues,
        }, session);
        result = { ticket, changed: true };
      });
    } finally {
      await session.endSession();
    }
    if (!result) throw new Error("Classification correction transaction did not complete");
    return result;
  }

  async updateStatus(id: string, status: TicketStatus): Promise<TicketDocument> {
    const ticket = await this.tickets.findById(id);
    if (!ticket) throw new HttpError(404, "TICKET_NOT_FOUND", "Ticket was not found");
    if (ticket.status !== status && !allowedTransitions[ticket.status].includes(status)) {
      throw new HttpError(409, "INVALID_STATUS_TRANSITION", `Cannot move a ${ticket.status} ticket to ${status}`);
    }
    if (ticket.status === status) return ticket;
    return this.tickets.saveStatus(ticket, status);
  }

  async retriage(id: string): Promise<TicketDocument> {
    const ticket = await this.tickets.findById(id);
    if (!ticket) throw new HttpError(404, "TICKET_NOT_FOUND", "Ticket was not found");
    const outcome = await this.triage.triage({ subject: ticket.subject, message: ticket.message });
    const updated = await this.tickets.saveRetriage(id, outcome);
    if (!updated) throw new HttpError(404, "TICKET_NOT_FOUND", "Ticket was not found");
    return updated;
  }
}
