import type { RequestHandler } from "express";
import type { UserRole } from "../types/domain.js";

export function requireRole(...allowedRoles: UserRole[]): RequestHandler {
  return (request, response, next) => {
    if (!request.authUser) {
      response.status(401).json({ error: { code: "UNAUTHENTICATED", message: "Authentication required" } });
      return;
    }
    if (!allowedRoles.includes(request.authUser.role)) {
      response.status(403).json({ error: { code: "FORBIDDEN", message: "You do not have permission to perform this action" } });
      return;
    }
    next();
  };
}
