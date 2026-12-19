import mongoose from "mongoose";
import type { TicketDocument } from "../models/ticket.model.js";
import { MongooseTicketCorrectionRepository, type TicketCorrectionRepository } from "../repositories/ticket-correction.repository.js";
import { MongooseTicketReviewRepository, type TicketReviewRepository } from "../repositories/ticket-review.repository.js";
import { MongooseTicketNoteRepository, type TicketNoteRepository } from "../repositories/ticket-note.repository.js";
import { MongooseTicketStatusHistoryRepository, type TicketStatusHistoryRepository } from "../repositories/ticket-status-history.repository.js";
import { MongooseTicketRepository, type TicketListQuery, type TicketListResult, type TicketQueueStatistics, type TicketRepository } from "../repositories/ticket.repository.js";
import type { Classification, TicketStatus } from "../types/domain.js";
import type { AuthenticatedUser } from "../types/auth.js";
import type { ClassificationCorrection } from "../validators/ticket.validator.js";
import { HttpError } from "../utils/http-error.js";
import { TicketTriageService, TriageFallbackError, type TicketTriageOutcome } from "./ticket-triage.service.js";
import { TicketTriageRecoveryService } from "./ticket-triage-recovery.service.js";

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
  private readonly triageRecovery: TicketTriageRecoveryService;

  constructor(
    private readonly tickets: TicketRepository = new MongooseTicketRepository(),
    private readonly corrections: TicketCorrectionRepository = new MongooseTicketCorrectionRepository(),
    private readonly triage = new TicketTriageService(),
    private readonly reviews: TicketReviewRepository = new MongooseTicketReviewRepository(),
    private readonly notes: TicketNoteRepository = new MongooseTicketNoteRepository(),
    triageRecovery?: TicketTriageRecoveryService,
    private readonly statusHistory: TicketStatusHistoryRepository = new MongooseTicketStatusHistoryRepository(),
  ) {
    this.triageRecovery = triageRecovery ?? new TicketTriageRecoveryService(this.tickets, this.triage);
  }

  list(query: TicketListQuery): Promise<TicketListResult> {
    return this.tickets.list(query);
  }

  statistics(): Promise<TicketQueueStatistics> {
    return this.tickets.statistics();
  }

  async get(id: string): Promise<{
    ticket: TicketDocument;
    corrections: Awaited<ReturnType<TicketCorrectionRepository["findPopulatedByTicket"]>>;
    notes: Awaited<ReturnType<TicketNoteRepository["findPopulatedByTicket"]>>;
    statusHistory: Awaited<ReturnType<TicketStatusHistoryRepository["findByTicket"]>>;
  }> {
    const ticket = await this.tickets.findPopulatedById(id);
    if (!ticket) throw new HttpError(404, "TICKET_NOT_FOUND", "Ticket was not found");
    const [corrections, notes, statusHistory] = await Promise.all([
      this.corrections.findPopulatedByTicket(ticket._id),
      this.notes.findPopulatedByTicket(ticket._id),
      this.statusHistory.findByTicket(ticket._id),
    ]);
    return { ticket, corrections, notes, statusHistory };
  }

  async addNote(id: string, body: string, actorId: string) {
    const ticket = await this.tickets.findById(id);
    if (!ticket) throw new HttpError(404, "TICKET_NOT_FOUND", "Ticket was not found");
    return this.notes.create({
      ticket: ticket._id,
      author: new mongoose.Types.ObjectId(actorId),
      body: body.trim(),
    });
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
            ...(ticket.triageHistory.at(-1)?.predictionId ? { predictionId: ticket.triageHistory.at(-1)!.predictionId } : {}),
            wasCorrection: false,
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
          ...(ticket.triageHistory.at(-1)?.predictionId ? { predictionId: ticket.triageHistory.at(-1)!.predictionId } : {}),
          previousValues,
          correctedValues,
        }, session);
        await this.reviews.createInSession({
          ticket: ticket._id,
          reviewedBy: new mongoose.Types.ObjectId(actorId),
          ...(ticket.triageHistory.at(-1)?.predictionId ? { predictionId: ticket.triageHistory.at(-1)!.predictionId } : {}),
          wasCorrection: true,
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

  async updateStatus(id: string, status: TicketStatus, actor: AuthenticatedUser | undefined): Promise<TicketDocument> {
    if (!actor || typeof actor.id !== "string" || !mongoose.Types.ObjectId.isValid(actor.id)) {
      throw new HttpError(401, "UNAUTHENTICATED", "A valid authenticated staff identity is required");
    }
    const actorRole = actor.role;
    if (actorRole !== "admin" && actorRole !== "agent") {
      throw new HttpError(403, "FORBIDDEN", "An active support staff identity is required");
    }
    if (!actor.isActive || typeof actor.name !== "string" || !actor.name.trim()
      || typeof actor.email !== "string" || !actor.email.trim()) {
      throw new HttpError(403, "FORBIDDEN", "An active support staff identity is required");
    }

    const session = await mongoose.startSession();
    let updated: TicketDocument | undefined;
    try {
      await session.withTransaction(async () => {
        const ticket = await this.tickets.findByIdInSession(id, session);
        if (!ticket) throw new HttpError(404, "TICKET_NOT_FOUND", "Ticket was not found");
        if (ticket.status === status) {
          updated = ticket;
          return;
        }
        if (!allowedTransitions[ticket.status].includes(status)) {
          throw new HttpError(409, "INVALID_STATUS_TRANSITION", `Cannot move a ${ticket.status} ticket to ${status}`);
        }

        const changed = await this.tickets.setStatusInSession(id, ticket.status, status, session);
        if (!changed) throw new HttpError(409, "STATUS_CONFLICT", "Ticket status changed concurrently; reload and try again");
        await this.statusHistory.createInSession({
          ticket: ticket._id,
          actorId: new mongoose.Types.ObjectId(actor.id),
          actorName: actor.name.trim(),
          actorEmail: actor.email.trim().toLowerCase(),
          actorRole,
          previousStatus: ticket.status,
          newStatus: status,
          source: "manual",
        }, session);
        updated = changed;
      });
    } finally {
      await session.endSession();
    }
    if (!updated) throw new Error("Ticket status transaction did not complete");
    return updated;
  }

  async retriage(id: string): Promise<TicketDocument> {
    const ticket = await this.tickets.findById(id);
    if (!ticket) throw new HttpError(404, "TICKET_NOT_FOUND", "Ticket was not found");
    if (!ticket.originalAiPrediction) {
      if (ticket.triageStatus === "failed") await this.triageRecovery.retryFailedTicket(id);
      else await this.triageRecovery.processTicket(id);
      const recovered = await this.tickets.findById(id);
      if (!recovered) throw new HttpError(404, "TICKET_NOT_FOUND", "Ticket was not found");
      return recovered;
    }
    let outcome: TicketTriageOutcome;
    try {
      outcome = await this.triage.triage({ subject: ticket.subject, message: ticket.message });
    } catch (error) {
      if (error instanceof TriageFallbackError) {
        const recorded = await this.tickets.recordRetriageFailure(id, error.attempt);
        if (!recorded) throw new HttpError(404, "TICKET_NOT_FOUND", "Ticket was not found");
      }
      throw error;
    }
    const updated = await this.tickets.saveRetriage(id, outcome);
    if (!updated) throw new HttpError(404, "TICKET_NOT_FOUND", "Ticket was not found");
    return updated;
  }
}
