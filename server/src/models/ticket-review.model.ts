import { model, Schema, type HydratedDocument } from "mongoose";
import { classificationSchema } from "./classification.schema.js";
import type { ITicketReview } from "../types/domain.js";

const ticketReviewSchema = new Schema<ITicketReview>(
  {
    ticket: { type: Schema.Types.ObjectId, ref: "Ticket", required: true },
    reviewedBy: { type: Schema.Types.ObjectId, ref: "User", required: true },
    predictionId: { type: String, trim: true, minlength: 36, maxlength: 36 },
    wasCorrection: { type: Boolean },
    reviewedClassification: { type: classificationSchema, required: true },
  },
  { timestamps: true, strict: "throw", versionKey: false },
);

ticketReviewSchema.index({ ticket: 1, createdAt: -1 }, { name: "review_ticket_created" });
ticketReviewSchema.index({ createdAt: -1 }, { name: "review_created" });

export const TicketReviewModel = model("TicketReview", ticketReviewSchema);
export type TicketReviewDocument = HydratedDocument<ITicketReview>;
