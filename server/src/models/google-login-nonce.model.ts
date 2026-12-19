import { model, Schema, type HydratedDocument } from "mongoose";

export interface IGoogleLoginNonce {
  nonceHash: string;
  expiresAt: Date;
}

const googleLoginNonceSchema = new Schema<IGoogleLoginNonce>({
  nonceHash: { type: String, required: true, match: /^[a-f0-9]{64}$/ },
  expiresAt: { type: Date, required: true },
}, { strict: "throw", versionKey: false });

googleLoginNonceSchema.index({ nonceHash: 1 }, { unique: true, name: "google_nonce_unique" });
googleLoginNonceSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0, name: "google_nonce_expiry_ttl" });

export const GoogleLoginNonceModel = model("GoogleLoginNonce", googleLoginNonceSchema);
export type GoogleLoginNonceDocument = HydratedDocument<IGoogleLoginNonce>;
