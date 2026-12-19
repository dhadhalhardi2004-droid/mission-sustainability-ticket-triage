import { model, Schema, type HydratedDocument } from "mongoose";
import type { ITicketNote } from "../types/domain.js";

const ticketNoteSchema = new Schema<ITicketNote>({
  ticket: { type: Schema.Types.ObjectId, ref: "Ticket", required: true },
  author: { type: Schema.Types.ObjectId, ref: "User", required: true },
  body: { type: String, required: true, trim: true, minlength: 1, maxlength: 2000 },
}, { timestamps: true, strict: "throw", versionKey: false });

ticketNoteSchema.index({ ticket: 1, createdAt: -1 }, { name: "ticket_note_ticket_created" });

export const TicketNoteModel = model("TicketNote", ticketNoteSchema);
export type TicketNoteDocument = HydratedDocument<ITicketNote>;
