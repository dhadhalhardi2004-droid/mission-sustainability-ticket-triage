import type { TicketCorrectionDocument } from "../models/ticket-correction.model.js";
import { TicketCorrectionModel } from "../models/ticket-correction.model.js";
import type { ITicketCorrection } from "../types/domain.js";
import type { Types } from "mongoose";
import type { ClientSession } from "mongoose";

export interface TicketCorrectionRepository {
  create(input: ITicketCorrection): Promise<TicketCorrectionDocument>;
  findByTicket(ticketObjectId: Types.ObjectId): Promise<TicketCorrectionDocument[]>;
  createInSession(input: ITicketCorrection, session: ClientSession): Promise<TicketCorrectionDocument>;
  findPopulatedByTicket(ticketObjectId: Types.ObjectId): Promise<TicketCorrectionDocument[]>;
}

export class MongooseTicketCorrectionRepository implements TicketCorrectionRepository {
  create(input: ITicketCorrection): Promise<TicketCorrectionDocument> {
    return TicketCorrectionModel.create(input);
  }

  findByTicket(ticketObjectId: Types.ObjectId): Promise<TicketCorrectionDocument[]> {
    return TicketCorrectionModel.find({ ticket: ticketObjectId }).sort({ createdAt: -1 }).exec();
  }

  async createInSession(input: ITicketCorrection, session: ClientSession): Promise<TicketCorrectionDocument> {
    const [correction] = await TicketCorrectionModel.create([input], { session });
    if (!correction) throw new Error("Correction history could not be created");
    return correction;
  }

  findPopulatedByTicket(ticketObjectId: Types.ObjectId): Promise<TicketCorrectionDocument[]> {
    return TicketCorrectionModel.find({ ticket: ticketObjectId })
      .sort({ createdAt: -1 })
      .populate({ path: "correctedBy", select: "name email role" })
      .exec();
  }
}
