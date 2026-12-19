import type { EmailOtpChallengeDocument } from "../models/email-otp-challenge.model.js";
import { EmailOtpChallengeModel } from "../models/email-otp-challenge.model.js";

export interface IssueOtpInput {
  email: string;
  name: string;
  codeHash: string;
  expiresAt: Date;
  sentAt: Date;
  cooldownMs: number;
}

export interface EmailOtpChallengeRepository {
  issue(input: IssueOtpInput): Promise<EmailOtpChallengeDocument | null>;
  findByEmail(email: string): Promise<EmailOtpChallengeDocument | null>;
  incrementAttempts(id: string, now: Date): Promise<void>;
  consume(id: string, codeHash: string, now: Date): Promise<boolean>;
  revoke(id: string, codeHash: string): Promise<void>;
}

export class MongooseEmailOtpChallengeRepository implements EmailOtpChallengeRepository {
  async issue(input: IssueOtpInput): Promise<EmailOtpChallengeDocument | null> {
    const cooldownEnd = new Date(input.sentAt.getTime() - input.cooldownMs);
    try {
      return await EmailOtpChallengeModel.findOneAndUpdate(
        {
          email: input.email,
          $or: [{ lastSentAt: { $lte: cooldownEnd } }, { lastSentAt: { $exists: false } }],
        },
        {
          $set: {
            name: input.name,
            codeHash: input.codeHash,
            attempts: 0,
            expiresAt: input.expiresAt,
            lastSentAt: input.sentAt,
            consumedAt: null,
          },
          $setOnInsert: { email: input.email },
        },
        { upsert: true, returnDocument: "after", runValidators: true },
      ).exec();
    } catch (error) {
      if (isDuplicateKey(error)) return null;
      throw error;
    }
  }

  findByEmail(email: string): Promise<EmailOtpChallengeDocument | null> {
    return EmailOtpChallengeModel.findOne({ email }).exec();
  }

  async incrementAttempts(id: string, now: Date): Promise<void> {
    await EmailOtpChallengeModel.updateOne(
      { _id: id, consumedAt: null, expiresAt: { $gt: now }, attempts: { $lt: 5 } },
      { $inc: { attempts: 1 } },
    ).exec();
  }

  async consume(id: string, codeHash: string, now: Date): Promise<boolean> {
    const result = await EmailOtpChallengeModel.updateOne(
      { _id: id, codeHash, consumedAt: null, expiresAt: { $gt: now }, attempts: { $lt: 5 } },
      { $set: { consumedAt: now } },
    ).exec();
    return result.modifiedCount === 1;
  }

  async revoke(id: string, codeHash: string): Promise<void> {
    await EmailOtpChallengeModel.deleteOne({ _id: id, codeHash, consumedAt: null }).exec();
  }
}

function isDuplicateKey(error: unknown): boolean {
  return typeof error === "object" && error !== null && "code" in error && error.code === 11000;
}
