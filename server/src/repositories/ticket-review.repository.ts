import type { ClientSession } from "mongoose";
import { TicketReviewModel, type TicketReviewDocument } from "../models/ticket-review.model.js";
import type { ITicketReview } from "../types/domain.js";

export interface TicketReviewRepository {
  createInSession(input: ITicketReview, session: ClientSession): Promise<TicketReviewDocument>;
}

export class MongooseTicketReviewRepository implements TicketReviewRepository {
  async createInSession(input: ITicketReview, session: ClientSession): Promise<TicketReviewDocument> {
    const [review] = await TicketReviewModel.create([input], { session });
    if (!review) throw new Error("Ticket review could not be recorded");
    return review;
  }
}
