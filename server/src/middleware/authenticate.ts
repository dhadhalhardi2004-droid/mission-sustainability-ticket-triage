import type { RequestHandler } from "express";
import { MongooseUserRepository } from "../repositories/user.repository.js";
import { getAccessCookieName } from "../utils/auth-cookies.js";
import { verifyAccessToken } from "../utils/jwt.js";

const users = new MongooseUserRepository();

export const authenticate: RequestHandler = async (request, response, next) => {
  const token = request.cookies?.[getAccessCookieName()];
  if (typeof token !== "string") {
    response.status(401).json({ error: { code: "UNAUTHENTICATED", message: "Authentication required" } });
    return;
  }

  const userId = verifyAccessToken(token);
  if (!userId) {
    response.status(401).json({ error: { code: "INVALID_TOKEN", message: "Authentication token is invalid or expired" } });
    return;
  }

  try {
    const user = await users.findById(userId);
    if (!user || !user.isActive) {
      response.status(401).json({ error: { code: "UNAUTHENTICATED", message: "Authentication required" } });
      return;
    }
    request.authUser = {
      id: user._id.toString(),
      name: user.name,
      email: user.email,
      role: user.role,
      isActive: user.isActive,
    };
    next();
  } catch (error) {
    next(error);
  }
};
