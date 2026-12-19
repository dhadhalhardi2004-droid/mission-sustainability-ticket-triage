import { model, Schema, type HydratedDocument } from "mongoose";

export interface IEmailOtpChallenge {
  email: string;
  name: string;
  codeHash: string;
  attempts: number;
  expiresAt: Date;
  lastSentAt: Date;
  consumedAt: Date | null;
}

const emailOtpChallengeSchema = new Schema<IEmailOtpChallenge>({
  email: { type: String, required: true, trim: true, lowercase: true, maxlength: 254 },
  name: { type: String, required: true, trim: true, maxlength: 120 },
  codeHash: { type: String, required: true, match: /^[a-f0-9]{64}$/ },
  attempts: { type: Number, required: true, min: 0, max: 5, default: 0 },
  expiresAt: { type: Date, required: true },
  lastSentAt: { type: Date, required: true },
  consumedAt: { type: Date, default: null },
}, { versionKey: false });

emailOtpChallengeSchema.index({ email: 1 }, { unique: true, name: "email_otp_email_unique" });
emailOtpChallengeSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0, name: "email_otp_expiry_ttl" });

export const EmailOtpChallengeModel = model("EmailOtpChallenge", emailOtpChallengeSchema);
export type EmailOtpChallengeDocument = HydratedDocument<IEmailOtpChallenge>;
