import jwt, { type JwtPayload } from "jsonwebtoken";
import { AUTH_AUDIENCE, AUTH_ISSUER } from "../constants/auth.js";
import { env } from "../config/env.js";

export function signAccessToken(userId: string): string {
  return jwt.sign({}, env.JWT_SECRET, {
    algorithm: "HS256",
    audience: AUTH_AUDIENCE,
    expiresIn: env.JWT_ACCESS_TOKEN_TTL_SECONDS,
    issuer: AUTH_ISSUER,
    subject: userId,
  });
}

export function verifyAccessToken(token: string): string | null {
  try {
    const payload = jwt.verify(token, env.JWT_SECRET, {
      algorithms: ["HS256"],
      audience: AUTH_AUDIENCE,
      issuer: AUTH_ISSUER,
    }) as JwtPayload;

    return typeof payload.sub === "string" ? payload.sub : null;
  } catch {
    return null;
  }
}
