import { Router } from "express";
import { rateLimit } from "express-rate-limit";
import { login, logout, getCurrentUser, requestEmailOtp, verifyEmailOtp, authenticateGoogle, requestGoogleNonce } from "../controllers/auth.controller.js";
import { LOGIN_RATE_LIMIT_MAX, LOGIN_RATE_LIMIT_WINDOW_MS } from "../constants/auth.js";
import { authenticate } from "../middleware/authenticate.js";
import { requireCsrfToken, requireTrustedOrigin } from "../middleware/csrf.js";
import { validateBody } from "../middleware/validate-body.js";
import { emailOtpRequestSchema, emailOtpVerifySchema, googleAuthBodySchema, loginBodySchema } from "../validators/auth.validator.js";
import { asyncHandler } from "../utils/async-handler.js";

export const authRouter = Router();

const loginRateLimiter = rateLimit({
  windowMs: LOGIN_RATE_LIMIT_WINDOW_MS,
  limit: LOGIN_RATE_LIMIT_MAX,
  standardHeaders: "draft-7",
  legacyHeaders: false,
  message: { error: { code: "LOGIN_RATE_LIMITED", message: "Too many login attempts" } },
});

const otpRequestRateLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 5,
  standardHeaders: "draft-7",
  legacyHeaders: false,
  message: { error: { code: "OTP_RATE_LIMITED", message: "Too many code requests. Please try again later." } },
});

const otpVerifyRateLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 10,
  standardHeaders: "draft-7",
  legacyHeaders: false,
  message: { error: { code: "OTP_RATE_LIMITED", message: "Too many verification attempts. Please try again later." } },
});

const googleRateLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 10,
  standardHeaders: "draft-7",
  legacyHeaders: false,
  message: { error: { code: "GOOGLE_RATE_LIMITED", message: "Too many sign-in attempts. Please try again later." } },
});

authRouter.post("/login", loginRateLimiter, requireTrustedOrigin, validateBody(loginBodySchema), asyncHandler(login));
authRouter.post("/otp/request", otpRequestRateLimiter, requireTrustedOrigin, validateBody(emailOtpRequestSchema), asyncHandler(requestEmailOtp));
authRouter.post("/otp/verify", otpVerifyRateLimiter, requireTrustedOrigin, validateBody(emailOtpVerifySchema), asyncHandler(verifyEmailOtp));
authRouter.get("/google/nonce", googleRateLimiter, requireTrustedOrigin, asyncHandler(requestGoogleNonce));
authRouter.post("/google", googleRateLimiter, requireTrustedOrigin, validateBody(googleAuthBodySchema), asyncHandler(authenticateGoogle));
authRouter.post("/logout", requireCsrfToken, logout);
authRouter.get("/me", authenticate, getCurrentUser);
