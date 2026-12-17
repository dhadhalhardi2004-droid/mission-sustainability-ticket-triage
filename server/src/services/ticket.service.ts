import { randomBytes } from "node:crypto";
import { MongoServerError } from "mongodb";
import type { TicketDocument } from "../models/ticket.model.js";
import type { TicketRepository } from "../repositories/ticket.repository.js";
import type { CreateTicketBody } from "../validators/ticket.validator.js";
import { TicketTriageService } from "./ticket-triage.service.js";

function generateTicketId(): string {
  const date = new Date().toISOString().slice(0, 10).replaceAll("-", "");
  return `MS-${date}-${randomBytes(4).toString("hex").toUpperCase()}`;
}

export class TicketService {
  constructor(
    private readonly repository: TicketRepository,
    private readonly triageService = new TicketTriageService(),
    private readonly idGenerator: () => string = generateTicketId,
  ) {}

  async create(input: CreateTicketBody): Promise<TicketDocument> {
    let ticket: TicketDocument | undefined;
    for (let attempt = 0; attempt < 3; attempt += 1) {
      try {
        ticket = await this.repository.create({ ...input, ticketId: this.idGenerator() });
        break;
      } catch (error) {
        const duplicateTicketId = error instanceof MongoServerError && error.code === 11000
          && (error.keyPattern?.ticketId === 1 || error.message.includes("ticket_id_unique"));
        if (!duplicateTicketId || attempt === 2) throw error;
      }
    }
    if (!ticket) throw new Error("Unable to allocate a unique ticket ID");

    const outcome = await this.triageService.triage({ subject: ticket.subject, message: ticket.message });
    const triaged = await this.repository.saveInitialTriage(ticket.id, outcome);
    if (!triaged) {
      console.error("Ticket was saved but initial triage could not be persisted", { ticketId: ticket.ticketId });
      return ticket;
    }
    return triaged;
  }
}
