import type { Request, Response } from "express";
import { Types } from "mongoose";
import { MongooseTicketRepository } from "../repositories/ticket.repository.js";
import { CustomerTicketService } from "../services/customer-ticket.service.js";
import { TicketService } from "../services/ticket.service.js";
import { HttpError } from "../utils/http-error.js";
import { customerTicketBodySchema, customerTicketIdParamsSchema, customerTicketQuerySchema } from "../validators/customer.validator.js";

const repository = new MongooseTicketRepository();
const customerTickets = new CustomerTicketService(repository, new TicketService(repository));

function customerIdentity(request: Request): { id: string; email: string } {
  const user = request.authUser;
  if (!user || !Types.ObjectId.isValid(user.id)) throw new HttpError(401, "UNAUTHENTICATED", "Authentication required");
  return { id: user.id, email: user.email };
}

export async function createCustomerTicket(request: Request, response: Response): Promise<void> {
  const input = customerTicketBodySchema.safeParse(request.body);
  if (!input.success) throw new HttpError(400, "VALIDATION_ERROR", "Ticket details are invalid");
  const user = request.authUser;
  if (!user) throw new HttpError(401, "UNAUTHENTICATED", "Authentication required");
  const ticket = await customerTickets.submit(input.data, user);
  response.status(201).json({ data: { ticketId: ticket.ticketId } });
}

export async function listCustomerTickets(request: Request, response: Response): Promise<void> {
  const query = customerTicketQuerySchema.safeParse(request.query);
  if (!query.success) throw new HttpError(400, "INVALID_QUERY", "Ticket query parameters are invalid");
  const result = await customerTickets.list(customerIdentity(request), query.data.page, query.data.limit);
  response.json({
    data: {
      tickets: result.tickets.map((ticket) => customerTicketDto(ticket)),
      pagination: {
        page: query.data.page,
        limit: query.data.limit,
        total: result.total,
        totalPages: Math.ceil(result.total / query.data.limit),
      },
    },
  });
}

export async function getCustomerTicket(request: Request, response: Response): Promise<void> {
  const params = customerTicketIdParamsSchema.safeParse(request.params);
  if (!params.success) throw new HttpError(400, "INVALID_TICKET_ID", "Ticket ID is invalid");
  const ticket = await customerTickets.get(customerIdentity(request), params.data.id);
  response.json({ data: { ticket: customerTicketDto(ticket, true) } });
}

function customerTicketDto(ticket: Awaited<ReturnType<CustomerTicketService["get"]>>, includeMessage = false) {
  return {
    id: ticket._id.toString(),
    ticketId: ticket.ticketId,
    subject: ticket.subject,
    ...(includeMessage ? { message: ticket.message } : {}),
    currentClassification: ticket.currentClassification,
    status: ticket.status,
    createdAt: ticket.createdAt,
    updatedAt: ticket.updatedAt,
  };
}
