import { createHash, createHmac, randomBytes, randomInt, timingSafeEqual } from "node:crypto";
import type { UserDocument } from "../models/user.model.js";
import type { EmailOtpChallengeRepository } from "../repositories/email-otp-challenge.repository.js";
import type { UserRepository } from "../repositories/user.repository.js";
import type { EmailSender } from "../integrations/email/email-sender.interface.js";
import { EmailDeliveryError } from "../integrations/email/email-delivery.error.js";
import type { GoogleIdentity, GoogleIdentityVerifier } from "../integrations/auth/google-id-token-verifier.js";
import { MongooseGoogleLoginNonceRepository, type GoogleLoginNonceRepository } from "../repositories/google-login-nonce.repository.js";
import { env } from "../config/env.js";
import { HttpError } from "../utils/http-error.js";

const INVALID_OTP = "The code is invalid or expired. Request a new code and try again.";
const AUTHENTICATION_FAILED = "Unable to authenticate with this account.";
const MAX_OTP_ATTEMPTS = 5;
const GOOGLE_NONCE_TTL_MS = 5 * 60 * 1000;

export class IdentityAuthService {
  constructor(
    private readonly users: UserRepository,
    private readonly challenges: EmailOtpChallengeRepository,
    private readonly emailSender: EmailSender,
    private readonly googleVerifier: GoogleIdentityVerifier,
    private readonly options: {
      otpSecret: string;
      otpTtlSeconds: number;
      resendCooldownSeconds: number;
      googleConfigured: boolean;
    } = {
      otpSecret: env.JWT_SECRET,
      otpTtlSeconds: env.OTP_TTL_SECONDS,
      resendCooldownSeconds: env.OTP_RESEND_COOLDOWN_SECONDS,
      googleConfigured: Boolean(env.GOOGLE_CLIENT_ID),
    },
    private readonly googleNonces: GoogleLoginNonceRepository = new MongooseGoogleLoginNonceRepository(),
  ) {}

  async createGoogleNonce(): Promise<string> {
    if (!this.options.googleConfigured) {
      throw new HttpError(503, "GOOGLE_AUTH_UNAVAILABLE", "Google sign-in is not configured.");
    }
    const nonce = randomBytes(32).toString("base64url");
    await this.googleNonces.create(hashGoogleNonce(nonce), new Date(Date.now() + GOOGLE_NONCE_TTL_MS));
    return nonce;
  }

  async requestEmailOtp(emailInput: string, nameInput: string): Promise<void> {
    const email = emailInput.trim().toLowerCase();
    const name = nameInput.trim();
    const existing = await this.users.findByEmail(email);
    if (existing && (!existing.isActive || existing.role === "admin")) return;

    const code = randomInt(0, 1_000_000).toString().padStart(6, "0");
    const codeHash = this.hashCode(email, code);
    const now = new Date();
    const challenge = await this.challenges.issue({
      email,
      name: existing?.name ?? name,
      codeHash,
      expiresAt: new Date(now.getTime() + this.options.otpTtlSeconds * 1000),
      sentAt: now,
      cooldownMs: this.options.resendCooldownSeconds * 1000,
    });
    if (!challenge) return;

    try {
      await this.emailSender.sendOtp(email, code, Math.max(1, Math.ceil(this.options.otpTtlSeconds / 60)));
    } catch (error) {
      const reason = error instanceof EmailDeliveryError ? error.kind : "provider";
      try {
        await this.challenges.revoke(challenge._id.toString(), codeHash);
      } catch {
        console.error("Failed to revoke undelivered OTP challenge");
      }
      console.warn("Email OTP delivery failed", { reason });
      throw new HttpError(503, "OTP_DELIVERY_UNAVAILABLE", "Email sign-in is temporarily unavailable. Please try again later.");
    }
  }

  async verifyEmailOtp(emailInput: string, codeInput: string): Promise<UserDocument> {
    const email = emailInput.trim().toLowerCase();
    const challenge = await this.challenges.findByEmail(email);
    const now = new Date();
    if (!challenge || challenge.consumedAt || challenge.expiresAt <= now || challenge.attempts >= MAX_OTP_ATTEMPTS) {
      throw new HttpError(401, "INVALID_OTP", INVALID_OTP);
    }

    const codeHash = this.hashCode(email, codeInput);
    if (!safeEqual(challenge.codeHash, codeHash)) {
      await this.challenges.incrementAttempts(challenge._id.toString(), now);
      throw new HttpError(401, "INVALID_OTP", INVALID_OTP);
    }
    if (!await this.challenges.consume(challenge._id.toString(), codeHash, now)) {
      throw new HttpError(401, "INVALID_OTP", INVALID_OTP);
    }

    const existing = await this.users.findByEmail(email);
    if (existing) {
      if (!existing.isActive || existing.role === "admin") throw new HttpError(401, "INVALID_OTP", INVALID_OTP);
      return existing;
    }

    try {
      return await this.users.create({ name: challenge.name, email, role: "customer" });
    } catch (error) {
      if (!isDuplicateKey(error)) throw error;
      const racedUser = await this.users.findByEmail(email);
      if (racedUser?.isActive && (racedUser.role === "agent" || racedUser.role === "customer")) return racedUser;
      throw new HttpError(401, "INVALID_OTP", INVALID_OTP);
    }
  }

  async authenticateGoogle(credential: string, nonce: string): Promise<UserDocument> {
    if (!this.options.googleConfigured) {
      throw new HttpError(503, "GOOGLE_AUTH_UNAVAILABLE", "Google sign-in is not configured.");
    }
    if (!/^[A-Za-z0-9_-]{43}$/.test(nonce) || !await this.googleNonces.consume(hashGoogleNonce(nonce), new Date())) {
      throw new HttpError(401, "GOOGLE_AUTH_FAILED", AUTHENTICATION_FAILED);
    }

    let identity: GoogleIdentity;
    try {
      identity = await this.googleVerifier.verify(credential, nonce);
    } catch {
      throw new HttpError(401, "GOOGLE_AUTH_FAILED", AUTHENTICATION_FAILED);
    }

    const bySubject = await this.users.findByGoogleSubject(identity.subject);
    if (bySubject) return this.assertGoogleLoginAllowed(bySubject);

    const byEmail = await this.users.findByEmail(identity.email);
    if (byEmail) {
      const eligible = this.assertGoogleLoginAllowed(byEmail);
      if (!await this.users.linkGoogleSubject(byEmail._id.toString(), identity.subject)) {
        throw new HttpError(401, "GOOGLE_AUTH_FAILED", AUTHENTICATION_FAILED);
      }
      return eligible;
    }

    try {
      return await this.users.create({
        name: identity.name,
        email: identity.email,
        role: "customer",
        googleSubject: identity.subject,
      });
    } catch (error) {
      if (!isDuplicateKey(error)) throw error;
      const racedUser = await this.users.findByGoogleSubject(identity.subject)
        ?? await this.users.findByEmail(identity.email);
      if (!racedUser) throw new HttpError(401, "GOOGLE_AUTH_FAILED", AUTHENTICATION_FAILED);
      const eligible = this.assertGoogleLoginAllowed(racedUser);
      if (!racedUser.googleSubject && !await this.users.linkGoogleSubject(racedUser._id.toString(), identity.subject)) {
        throw new HttpError(401, "GOOGLE_AUTH_FAILED", AUTHENTICATION_FAILED);
      }
      if (racedUser.googleSubject && racedUser.googleSubject !== identity.subject) {
        throw new HttpError(401, "GOOGLE_AUTH_FAILED", AUTHENTICATION_FAILED);
      }
      return eligible;
    }
  }

  private assertGoogleLoginAllowed(user: UserDocument): UserDocument {
    if (!user.isActive || user.role === "admin") {
      throw new HttpError(401, "GOOGLE_AUTH_FAILED", AUTHENTICATION_FAILED);
    }
    return user;
  }

  private hashCode(email: string, code: string): string {
    return createHmac("sha256", this.options.otpSecret).update(email).update(":").update(code).digest("hex");
  }
}

function hashGoogleNonce(nonce: string): string {
  return createHash("sha256").update(nonce).digest("hex");
}

function safeEqual(first: string, second: string): boolean {
  const a = Buffer.from(first, "hex");
  const b = Buffer.from(second, "hex");
  return a.length === b.length && timingSafeEqual(a, b);
}

function isDuplicateKey(error: unknown): boolean {
  return typeof error === "object" && error !== null && "code" in error && error.code === 11000;
}
