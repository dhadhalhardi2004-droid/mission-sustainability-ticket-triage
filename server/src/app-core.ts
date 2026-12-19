import { createRequire } from "node:module";
import cors from "cors";
import cookieParser from "cookie-parser";
import express from "express";
import type { RequestHandler } from "express";
import { rateLimit } from "express-rate-limit";
import type { HelmetOptions } from "helmet";
import { env } from "./config/env.js";
import { isTrustedClientOrigin } from "./config/trusted-origins.js";
import { errorHandler } from "./middleware/error-handler.js";
import { notFound } from "./middleware/not-found.js";
import { healthRouter } from "./routes/health.routes.js";
import { authRouter } from "./routes/auth.routes.js";
import { adminRouter } from "./routes/admin.routes.js";
import { ticketRouter } from "./routes/ticket.routes.js";
import { docsRouter } from "./routes/docs.routes.js";
import { customerRouter } from "./routes/customer.routes.js";

export const app = express();
type HelmetFactory = (options?: Readonly<HelmetOptions>) => RequestHandler;
const helmet = createRequire(import.meta.url)("helmet") as HelmetFactory;

export const API_RATE_LIMIT_RESPONSE = {
  error: { code: "RATE_LIMITED", message: "Too many requests. Please wait a moment and try again." },
};

const corsOptions: Parameters<typeof cors>[0] = {
  origin: (origin, callback) => callback(null, !origin || isTrustedClientOrigin(origin, env.CLIENT_ORIGIN)),
  credentials: true,
};
const corsMiddleware = cors(corsOptions);

export function createApiRateLimiter(limit = 100, windowMs = 60_000) {
  return rateLimit({ windowMs, limit, standardHeaders: "draft-7", legacyHeaders: false, message: API_RATE_LIMIT_RESPONSE });
}

app.disable("x-powered-by");
app.use(helmet());
app.use(corsMiddleware);
app.use(cookieParser());
app.use(express.json({ limit: "16kb" }));
// Browser E2E journeys intentionally make many authenticated requests from one test IP.
app.use(createApiRateLimiter(env.NODE_ENV === "test" ? 1_000 : 100));

app.get("/", (_request, response) => response.json({ status: "ok", service: "mission-sustainability-api" }));
app.get("/health", (_request, response) => response.json({ status: "ok" }));
app.use("/api/health", healthRouter);
app.use("/api/docs", docsRouter);
app.use("/api/auth", authRouter);
app.use("/api/admin", adminRouter);
app.use("/api/tickets", ticketRouter);
app.use("/api/customer", customerRouter);
app.use(notFound);
app.use(errorHandler);
