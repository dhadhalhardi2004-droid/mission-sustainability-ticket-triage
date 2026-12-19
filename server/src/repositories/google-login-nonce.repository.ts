import { GoogleLoginNonceModel } from "../models/google-login-nonce.model.js";

export interface GoogleLoginNonceRepository {
  create(nonceHash: string, expiresAt: Date): Promise<void>;
  consume(nonceHash: string, now: Date): Promise<boolean>;
}

export class MongooseGoogleLoginNonceRepository implements GoogleLoginNonceRepository {
  async create(nonceHash: string, expiresAt: Date): Promise<void> {
    await GoogleLoginNonceModel.create({ nonceHash, expiresAt });
  }

  async consume(nonceHash: string, now: Date): Promise<boolean> {
    const state = await GoogleLoginNonceModel.findOneAndDelete({ nonceHash, expiresAt: { $gt: now } }).exec();
    return state !== null;
  }
}
