import type { ClientSession, Types } from "mongoose";
import { TicketStatusHistoryModel, type TicketStatusHistoryDocument } from "../models/ticket-status-history.model.js";
import type { ITicketStatusHistory } from "../types/domain.js";

export interface TicketStatusHistoryRepository {
  createInSession(input: ITicketStatusHistory, session: ClientSession): Promise<TicketStatusHistoryDocument>;
  findByTicket(ticketId: Types.ObjectId): Promise<TicketStatusHistoryDocument[]>;
}

export class MongooseTicketStatusHistoryRepository implements TicketStatusHistoryRepository {
  async createInSession(input: ITicketStatusHistory, session: ClientSession): Promise<TicketStatusHistoryDocument> {
    const [record] = await TicketStatusHistoryModel.create([input], { session });
    if (!record) throw new Error("Ticket status history could not be created");
    return record;
  }

  findByTicket(ticketId: Types.ObjectId): Promise<TicketStatusHistoryDocument[]> {
    return TicketStatusHistoryModel.find({ ticket: ticketId }).sort({ createdAt: 1, _id: 1 }).exec();
  }
}
