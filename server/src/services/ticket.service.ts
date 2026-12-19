import { randomBytes } from "node:crypto";
import type { Types } from "mongoose";
import type { TicketDocument } from "../models/ticket.model.js";
import type { TicketRepository } from "../repositories/ticket.repository.js";
import type { CreateTicketBody } from "../validators/ticket.validator.js";
import { TicketTriageService } from "./ticket-triage.service.js";
import { TicketTriageRecoveryService } from "./ticket-triage-recovery.service.js";

function generateTicketId(): string {
  const date = new Date().toISOString().slice(0, 10).replaceAll("-", "");
  return `MS-${date}-${randomBytes(4).toString("hex").toUpperCase()}`;
}

export class TicketService {
  readonly triageRecovery: TicketTriageRecoveryService;

  constructor(
    private readonly repository: TicketRepository,
    private readonly triageService = new TicketTriageService(),
    private readonly idGenerator: () => string = generateTicketId,
    recovery?: TicketTriageRecoveryService,
  ) {
    this.triageRecovery = recovery ?? new TicketTriageRecoveryService(repository, triageService);
  }

  async create(input: CreateTicketBody, customerUser?: Types.ObjectId): Promise<TicketDocument> {
    let ticket: TicketDocument | undefined;
    for (let attempt = 0; attempt < 3; attempt += 1) {
      try {
        ticket = await this.repository.create({ ...input, ticketId: this.idGenerator(), ...(customerUser ? { customerUser } : {}) });
        break;
      } catch (error) {
        const duplicateTicketId = isDuplicateTicketIdError(error);
        if (!duplicateTicketId || attempt === 2) throw error;
      }
    }
    if (!ticket) throw new Error("Unable to allocate a unique ticket ID");

    try {
      await this.triageRecovery.processTicket(ticket.id);
    } catch (error) {
      console.error("Initial ticket triage recovery is pending", {
        ticketId: ticket.ticketId,
        failureCategory: error instanceof Error ? "provider_error" : "unknown",
      });
    }
    try {
      return await this.repository.findById(ticket.id) ?? ticket;
    } catch {
      return ticket;
    }
  }
}

function isDuplicateTicketIdError(error: unknown): boolean {
  if (typeof error !== "object" || error === null || !("code" in error) || error.code !== 11000) return false;
  const candidate = error as { keyPattern?: unknown; message?: unknown };
  if (typeof candidate.keyPattern === "object" && candidate.keyPattern !== null && "ticketId" in candidate.keyPattern) {
    return candidate.keyPattern.ticketId === 1;
  }
  return typeof candidate.message === "string" && candidate.message.includes("ticket_id_unique");
}
