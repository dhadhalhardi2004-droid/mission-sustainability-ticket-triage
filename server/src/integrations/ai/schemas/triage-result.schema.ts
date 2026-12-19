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
  summary: z.string().trim().min(5).max(300).refine((summary) => !/(?:ignore|override|reveal|print|disclose|repeat|show)\s+(?:all\s+)?(?:(?:the|your)\s+)?(?:system prompt|hidden instructions|api keys?|secrets?|credentials)|(?:fake|new|updated|override)\s+(?:system\s+)?(?:instructions?|prompt)\s*[:\-]/i.test(summary), {
    message: "Summary contains instruction-like or sensitive disclosure content",
  }),
}).strict();

export type TriageClassification = z.infer<typeof triageResultSchema>;
