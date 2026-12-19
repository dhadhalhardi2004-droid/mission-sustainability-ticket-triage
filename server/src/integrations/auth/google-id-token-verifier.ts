import { OAuth2Client } from "google-auth-library";
import { env } from "../../config/env.js";

export interface GoogleIdentity {
  subject: string;
  email: string;
  name: string;
}

export interface GoogleIdentityVerifier {
  verify(credential: string, expectedNonce: string): Promise<GoogleIdentity>;
}

interface GoogleTokenPayload {
  sub?: string;
  email?: string;
  email_verified?: boolean;
  name?: string;
  nonce?: string;
}

interface GoogleTokenTicket {
  getPayload(): GoogleTokenPayload | undefined;
}

interface GoogleTokenClient {
  verifyIdToken(options: { idToken: string; audience: string }): Promise<GoogleTokenTicket>;
}

export class GoogleIdTokenVerifier implements GoogleIdentityVerifier {
  constructor(
    private readonly client: GoogleTokenClient = new OAuth2Client(),
    private readonly clientId = env.GOOGLE_CLIENT_ID,
  ) {}

  async verify(credential: string, expectedNonce: string): Promise<GoogleIdentity> {
    if (!this.clientId) throw new Error("Google sign-in is not configured");
    const ticket = await this.client.verifyIdToken({ idToken: credential, audience: this.clientId });
    const payload = ticket.getPayload();
    if (!payload?.sub || !payload.email || payload.email_verified !== true || !payload.name || payload.nonce !== expectedNonce) {
      throw new Error("Google identity is incomplete or unverified");
    }
    return { subject: payload.sub, email: payload.email.trim().toLowerCase(), name: payload.name.trim() };
  }
}
