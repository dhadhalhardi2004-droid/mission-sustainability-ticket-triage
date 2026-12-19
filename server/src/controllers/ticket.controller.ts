import type { Request, Response } from "express";
import type { Types } from "mongoose";
import type { TicketDocument } from "../models/ticket.model.js";
import type { TicketCorrectionDocument } from "../models/ticket-correction.model.js";
import type { TicketNoteDocument } from "../models/ticket-note.model.js";
import type { TicketStatusHistoryDocument } from "../models/ticket-status-history.model.js";
import type { TicketManagementService } from "../services/ticket-management.service.js";
import type { TicketService } from "../services/ticket.service.js";
import { HttpError } from "../utils/http-error.js";
import {
  classificationCorrectionSchema,
  ticketIdParamsSchema,
  ticketListQuerySchema,
  ticketStatusBodySchema,
  ticketNoteBodySchema,
} from "../validators/ticket.validator.js";

function parseTicketId(request: Request): string {
  const parsed = ticketIdParamsSchema.safeParse(request.params);
  if (!parsed.success) throw new HttpError(400, "INVALID_TICKET_ID", "Ticket ID is invalid");
  return parsed.data.id;
}

function assignedAgentDto(reference: Types.ObjectId | null) {
  if (!reference) return null;
  const agent = reference as unknown as { _id: Types.ObjectId; name: string; email: string; role: string };
  if (!agent.name || !agent.email || !agent.role) return { id: agent.toString() };
  return { id: agent._id.toString(), name: agent.name, email: agent.email, role: agent.role };
}

function ticketDto(ticket: TicketDocument, includeMessage = false) {
  return {
    id: ticket._id.toString(),
    ticketId: ticket.ticketId,
    customerName: ticket.customerName,
    customerEmail: ticket.customerEmail,
    subject: ticket.subject,
    ...(includeMessage ? { message: ticket.message } : {}),
    originalAiPrediction: ticket.originalAiPrediction,
    currentClassification: ticket.currentClassification,
    triageProvider: ticket.triageProvider,
    triageStatus: ticket.triageStatus,
    triageDuration: ticket.triageDuration,
    triageModel: ticket.triageModel ?? null,
    triageFailureCategory: ticket.triageFailureCategory ?? null,
    triageRecoveryAttempts: ticket.triageRecoveryAttempts,
    triagedAt: ticket.triagedAt,
    triageHistory: ticket.triageHistory,
    status: ticket.status,
    assignedAgent: assignedAgentDto(ticket.assignedAgent),
    createdAt: ticket.createdAt,
    updatedAt: ticket.updatedAt,
  };
}

function correctionDto(correction: TicketCorrectionDocument) {
  const correctedBy = correction.correctedBy as unknown as {
    _id: Types.ObjectId;
    name: string;
    email: string;
    role: string;
  };
  return {
    id: correction._id.toString(),
    predictionId: correction.predictionId ?? null,
    previousValues: correction.previousValues,
    correctedValues: correction.correctedValues,
    correctedBy: correctedBy.name
      ? { id: correctedBy._id.toString(), name: correctedBy.name, email: correctedBy.email, role: correctedBy.role }
      : { id: correctedBy.toString() },
    createdAt: correction.createdAt,
  };
}

function noteDto(note: TicketNoteDocument, actingUser?: { id: string; name: string; role: string }) {
  const author = note.author as unknown as { _id: Types.ObjectId; name: string; email: string; role: string };
  return {
    id: note._id.toString(),
    body: note.body,
    author: author.name
      ? { id: author._id.toString(), name: author.name, role: author.role }
      : actingUser ?? { id: author.toString(), name: "Support team", role: "agent" },
    createdAt: note.createdAt,
  };
}

function statusHistoryDto(record: TicketStatusHistoryDocument) {
  return {
    id: record._id.toString(),
    actor: {
      id: record.actorId.toString(),
      name: record.actorName,
      email: record.actorEmail,
      role: record.actorRole,
    },
    previousStatus: record.previousStatus,
    newStatus: record.newStatus,
    source: record.source,
    createdAt: record.createdAt,
  };
}

export function createPublicTicketController(ticketService: TicketService) {
  return async (request: Request, response: Response): Promise<void> => {
    const ticket = await ticketService.create(request.body);
    response.status(201).json({ data: { ticketId: ticket.ticketId } });
  };
}

export function createTicketManagementController(service: TicketManagementService) {
  return {
    list: async (request: Request, response: Response): Promise<void> => {
      const parsed = ticketListQuerySchema.safeParse(request.query);
      if (!parsed.success) throw new HttpError(400, "INVALID_QUERY", "Ticket query parameters are invalid");
      const result = await service.list(parsed.data);
      response.json({
        data: {
          tickets: result.tickets.map((ticket) => ticketDto(ticket)),
          pagination: {
            page: parsed.data.page,
            limit: parsed.data.limit,
            total: result.total,
            totalPages: Math.ceil(result.total / parsed.data.limit),
          },
        },
      });
    },
    statistics: async (_request: Request, response: Response): Promise<void> => {
      response.json({ data: await service.statistics() });
    },
    get: async (request: Request, response: Response): Promise<void> => {
      const { ticket, corrections, notes, statusHistory } = await service.get(parseTicketId(request));
      response.json({ data: { ticket: ticketDto(ticket, true), corrections: corrections.map(correctionDto), notes: notes.map((note) => noteDto(note)), statusHistory: statusHistory.map(statusHistoryDto) } });
    },
    addNote: async (request: Request, response: Response): Promise<void> => {
      const parsed = ticketNoteBodySchema.safeParse(request.body);
      if (!parsed.success) throw new HttpError(400, "INVALID_NOTE", "The internal note is invalid");
      const note = await service.addNote(parseTicketId(request), parsed.data.body, request.authUser!.id);
      response.status(201).json({ data: { note: noteDto(note, request.authUser) } });
    },
    correct: async (request: Request, response: Response): Promise<void> => {
      const parsed = classificationCorrectionSchema.safeParse(request.body);
      if (!parsed.success) throw new HttpError(400, "INVALID_CLASSIFICATION", "Classification changes are invalid");
      const result = await service.correct(parseTicketId(request), parsed.data, request.authUser!.id);
      response.json({ data: { ticket: ticketDto(result.ticket), changed: result.changed } });
    },
    updateStatus: async (request: Request, response: Response): Promise<void> => {
      const parsed = ticketStatusBodySchema.safeParse(request.body);
      if (!parsed.success) throw new HttpError(400, "INVALID_STATUS", "Ticket status is invalid");
      const ticket = await service.updateStatus(parseTicketId(request), parsed.data.status, request.authUser);
      response.json({ data: { ticket: ticketDto(ticket) } });
    },
    retriage: async (request: Request, response: Response): Promise<void> => {
      const ticket = await service.retriage(parseTicketId(request));
      response.json({ data: { ticket: ticketDto(ticket) } });
    },
  };
}
