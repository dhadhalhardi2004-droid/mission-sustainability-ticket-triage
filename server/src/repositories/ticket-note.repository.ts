import type { Types } from "mongoose";
import type { TicketNoteDocument } from "../models/ticket-note.model.js";
import { TicketNoteModel } from "../models/ticket-note.model.js";
import type { ITicketNote } from "../types/domain.js";

export interface TicketNoteRepository {
  create(input: ITicketNote): Promise<TicketNoteDocument>;
  findPopulatedByTicket(ticketId: Types.ObjectId): Promise<TicketNoteDocument[]>;
}

export class MongooseTicketNoteRepository implements TicketNoteRepository {
  create(input: ITicketNote): Promise<TicketNoteDocument> {
    return TicketNoteModel.create(input);
  }

  findPopulatedByTicket(ticketId: Types.ObjectId): Promise<TicketNoteDocument[]> {
    return TicketNoteModel.find({ ticket: ticketId })
      .sort({ createdAt: 1, _id: 1 })
      .populate({ path: "author", select: "name email role" })
      .exec();
  }
}
