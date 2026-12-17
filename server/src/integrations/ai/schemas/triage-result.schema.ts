import { z } from "zod";
import {
  TICKET_CATEGORIES,
  TICKET_PRIORITIES,
  TICKET_SENTIMENTS,
} from "../../../constants/ticket.js";

export const triageResultSchema = z.object({
  category: z.enum(TICKET_CATEGORIES),
  priority: z.enum(TICKET_PRIORITIES),
  sentiment: z.enum(TICKET_SENTIMENTS),
  summary: z.string().trim().min(5).max(300),
}).strict();

export type TriageClassification = z.infer<typeof triageResultSchema>;
