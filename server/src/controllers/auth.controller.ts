import type { Request, Response } from "express";
import { AuthService } from "../services/auth.service.js";
import { MongooseUserRepository } from "../repositories/user.repository.js";
import {
  clearAuthCookies,
  getCsrfCookieName,
  setAuthCookies,
} from "../utils/auth-cookies.js";
import { toPublicUser } from "../utils/public-user.js";
import { IdentityAuthService } from "../services/identity-auth.service.js";
import { MongooseEmailOtpChallengeRepository } from "../repositories/email-otp-challenge.repository.js";
import { SmtpEmailSender } from "../integrations/email/smtp-email-sender.js";
import { GoogleIdTokenVerifier } from "../integrations/auth/google-id-token-verifier.js";

const authService = new AuthService(new MongooseUserRepository());
const identityService = new IdentityAuthService(
  new MongooseUserRepository(),
  new MongooseEmailOtpChallengeRepository(),
  new SmtpEmailSender(),
  new GoogleIdTokenVerifier(),
);

export async function login(request: Request, response: Response): Promise<void> {
  const { email, password } = request.body as { email: string; password: string };
  const user = await authService.login(email, password);
  const csrfToken = setAuthCookies(response, user._id.toString());
  response.status(200).json({ data: { user: toPublicUser(user), csrfToken } });
}

export function logout(_request: Request, response: Response): void {
  clearAuthCookies(response);
  response.status(200).json({ data: { message: "Logged out" } });
}

export function getCurrentUser(request: Request, response: Response): void {
  if (!request.authUser) {
    response.status(401).json({ error: { code: "UNAUTHENTICATED", message: "Authentication required" } });
    return;
  }

  response.status(200).json({
    data: {
      user: request.authUser,
      csrfToken: request.cookies?.[getCsrfCookieName()],
    },
  });
}

export async function requestEmailOtp(request: Request, response: Response): Promise<void> {
  const { email, name } = request.body as { email: string; name: string };
  await identityService.requestEmailOtp(email, name);
  response.status(202).json({ data: { message: "If this address can use email sign-in, a code has been sent." } });
}

export async function verifyEmailOtp(request: Request, response: Response): Promise<void> {
  const { email, code } = request.body as { email: string; code: string };
  const user = await identityService.verifyEmailOtp(email, code);
  const csrfToken = setAuthCookies(response, user._id.toString());
  response.status(200).json({ data: { user: toPublicUser(user), csrfToken } });
}

export async function authenticateGoogle(request: Request, response: Response): Promise<void> {
  const { credential, nonce } = request.body as { credential: string; nonce: string };
  const user = await identityService.authenticateGoogle(credential, nonce);
  const csrfToken = setAuthCookies(response, user._id.toString());
  response.status(200).json({ data: { user: toPublicUser(user), csrfToken } });
}

export async function requestGoogleNonce(_request: Request, response: Response): Promise<void> {
  const nonce = await identityService.createGoogleNonce();
  response.setHeader("Cache-Control", "no-store");
  response.status(200).json({ data: { nonce } });
}
