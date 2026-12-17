import { Router } from "express";
import rateLimit from "express-rate-limit";
import { login, logout, getCurrentUser } from "../controllers/auth.controller.js";
import { LOGIN_RATE_LIMIT_MAX, LOGIN_RATE_LIMIT_WINDOW_MS } from "../constants/auth.js";
import { authenticate } from "../middleware/authenticate.js";
import { requireCsrfToken, requireTrustedOrigin } from "../middleware/csrf.js";
import { validateBody } from "../middleware/validate-body.js";
import { loginBodySchema } from "../validators/auth.validator.js";
import { asyncHandler } from "../utils/async-handler.js";

export const authRouter = Router();

const loginRateLimiter = rateLimit({
  windowMs: LOGIN_RATE_LIMIT_WINDOW_MS,
  limit: LOGIN_RATE_LIMIT_MAX,
  standardHeaders: "draft-7",
  legacyHeaders: false,
  message: { error: { code: "LOGIN_RATE_LIMITED", message: "Too many login attempts" } },
});

authRouter.post("/login", loginRateLimiter, requireTrustedOrigin, validateBody(loginBodySchema), asyncHandler(login));
authRouter.post("/logout", requireCsrfToken, logout);
authRouter.get("/me", authenticate, getCurrentUser);
