import { z } from "zod";
import { TICKET_CATEGORIES, TICKET_PRIORITIES, TICKET_SENTIMENTS, TICKET_STATUSES } from "../constants/ticket.js";

export const createTicketBodySchema = z.object({
  customerName: z.string().trim().min(1).max(120),
  customerEmail: z.string().trim().email().max(254).transform((email) => email.toLowerCase()),
  subject: z.string().trim().min(1).max(200),
  message: z.string().trim().min(1).max(10000),
}).strict();

export type CreateTicketBody = z.infer<typeof createTicketBodySchema>;

export const ticketListQuerySchema = z.object({
  page: z.coerce.number().int().min(1).max(1_000_000).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
  search: z.string().trim().min(1).max(100).optional(),
  category: z.enum(TICKET_CATEGORIES).optional(),
  priority: z.enum(TICKET_PRIORITIES).optional(),
  status: z.enum(TICKET_STATUSES).optional(),
  sort: z.enum(["asc", "desc"]).default("desc"),
}).strict();

export const ticketIdParamsSchema = z.object({ id: z.string().regex(/^[a-f\d]{24}$/i) }).strict();

export const classificationCorrectionSchema = z.object({
  category: z.enum(TICKET_CATEGORIES).optional(),
  priority: z.enum(TICKET_PRIORITIES).optional(),
  sentiment: z.enum(TICKET_SENTIMENTS).optional(),
  summary: z.string().trim().min(5).max(300).optional(),
}).strict().refine((value) => Object.keys(value).length > 0, "At least one classification field is required");

export const ticketStatusBodySchema = z.object({ status: z.enum(TICKET_STATUSES) }).strict();
export const ticketNoteBodySchema = z.object({ body: z.string().trim().min(1).max(2000) }).strict();

export type ClassificationCorrection = z.infer<typeof classificationCorrectionSchema>;
