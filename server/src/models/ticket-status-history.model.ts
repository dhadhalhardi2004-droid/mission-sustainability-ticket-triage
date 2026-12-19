import { model, Schema, type HydratedDocument } from "mongoose";
import { TICKET_STATUSES } from "../constants/ticket.js";
import { USER_ROLES } from "../constants/user.js";
import type { ITicketStatusHistory } from "../types/domain.js";

const ticketStatusHistorySchema = new Schema<ITicketStatusHistory>(
  {
    ticket: { type: Schema.Types.ObjectId, ref: "Ticket", required: true },
    actorId: { type: Schema.Types.ObjectId, ref: "User", required: true },
    actorName: { type: String, required: true, trim: true, minlength: 1, maxlength: 120 },
    actorEmail: { type: String, required: true, trim: true, lowercase: true, maxlength: 254 },
    actorRole: { type: String, enum: USER_ROLES.filter((role) => role !== "customer"), required: true },
    previousStatus: { type: String, enum: TICKET_STATUSES, required: true },
    newStatus: { type: String, enum: TICKET_STATUSES, required: true },
    source: { type: String, enum: ["manual", "system"], required: true, default: "manual" },
  },
  { timestamps: true, strict: "throw", versionKey: false },
);

ticketStatusHistorySchema.index({ ticket: 1, createdAt: 1, _id: 1 }, { name: "status_history_ticket_order" });
ticketStatusHistorySchema.index({ actorId: 1, createdAt: -1 }, { name: "status_history_actor_created" });

export const TicketStatusHistoryModel = model("TicketStatusHistory", ticketStatusHistorySchema);
export type TicketStatusHistoryDocument = HydratedDocument<ITicketStatusHistory>;
