import { Schema } from "mongoose";
import {
  TICKET_CATEGORIES,
  TICKET_PRIORITIES,
  TICKET_SENTIMENTS,
} from "../constants/ticket.js";
import type { Classification } from "../types/domain.js";

export const classificationSchema = new Schema<Classification>(
  {
    category: { type: String, enum: TICKET_CATEGORIES, required: true },
    priority: { type: String, enum: TICKET_PRIORITIES, required: true },
    sentiment: { type: String, enum: TICKET_SENTIMENTS, required: true },
    summary: { type: String, required: true, trim: true, minlength: 1, maxlength: 500 },
  },
  { _id: false, strict: "throw" },
);
