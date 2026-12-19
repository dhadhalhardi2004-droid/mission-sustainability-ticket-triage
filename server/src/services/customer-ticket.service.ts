import { Types } from "mongoose";
import type { TicketDocument } from "../models/ticket.model.js";
import type { MongooseTicketRepository } from "../repositories/ticket.repository.js";
import type { CreateTicketBody } from "../validators/ticket.validator.js";
import { HttpError } from "../utils/http-error.js";
import type { TicketService } from "./ticket.service.js";

export class CustomerTicketService {
  constructor(private readonly tickets: MongooseTicketRepository, private readonly ticketCreation: TicketService) {}

  submit(input: Pick<CreateTicketBody, "subject" | "message">, customer: { id: string; name: string; email: string }): Promise<TicketDocument> {
    return this.ticketCreation.create({ ...input, customerName: customer.name, customerEmail: customer.email }, new Types.ObjectId(customer.id));
  }

  list(customer: { id: string; email: string }, page: number, limit: number) {
    return this.tickets.listByCustomer(customer.id, customer.email, page, limit);
  }

  async get(customer: { id: string; email: string }, ticketId: string): Promise<TicketDocument> {
    const ticket = await this.tickets.findOwnedById(ticketId, customer.id, customer.email);
    if (!ticket) throw new HttpError(404, "TICKET_NOT_FOUND", "Ticket was not found");
    return ticket;
  }
}
