import { model, Schema, type HydratedDocument } from "mongoose";
import { classificationSchema } from "./classification.schema.js";
import type { ITicketCorrection } from "../types/domain.js";

const ticketCorrectionSchema = new Schema<ITicketCorrection>(
  {
    ticket: { type: Schema.Types.ObjectId, ref: "Ticket", required: true },
    correctedBy: { type: Schema.Types.ObjectId, ref: "User", required: true },
    previousValues: { type: classificationSchema, required: true },
    correctedValues: { type: classificationSchema, required: true },
  },
  { timestamps: true, strict: "throw", versionKey: false },
);

ticketCorrectionSchema.index({ ticket: 1, createdAt: -1 }, { name: "correction_ticket_created" });
ticketCorrectionSchema.index({ correctedBy: 1, createdAt: -1 }, { name: "correction_agent_created" });
ticketCorrectionSchema.index({ createdAt: -1 }, { name: "correction_created" });

export const TicketCorrectionModel = model<ITicketCorrection>("TicketCorrection", ticketCorrectionSchema);
export type TicketCorrectionDocument = HydratedDocument<ITicketCorrection>;
