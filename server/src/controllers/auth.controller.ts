import type { Request, Response } from "express";
import { AuthService } from "../services/auth.service.js";
import { MongooseUserRepository } from "../repositories/user.repository.js";
import {
  clearAuthCookies,
  getCsrfCookieName,
  setAuthCookies,
} from "../utils/auth-cookies.js";
import { toPublicUser } from "../utils/public-user.js";

const authService = new AuthService(new MongooseUserRepository());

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
