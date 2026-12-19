import { createRequire } from "node:module";
import cors from "cors";
import cookieParser from "cookie-parser";
import express from "express";
import type { RequestHandler } from "express";
import { rateLimit } from "express-rate-limit";
import type { HelmetOptions } from "helmet";
import { env } from "./config/env.js";
import { connectToDatabase, safeMongoConnectionError } from "./config/database.js";
import { errorHandler } from "./middleware/error-handler.js";
import { notFound } from "./middleware/not-found.js";
import { healthRouter } from "./routes/health.routes.js";
import { authRouter } from "./routes/auth.routes.js";
import { adminRouter } from "./routes/admin.routes.js";
import { ticketRouter } from "./routes/ticket.routes.js";
import { docsRouter } from "./routes/docs.routes.js";
import { customerRouter } from "./routes/customer.routes.js";
import { ensureInitialAdmin } from "./services/auth.service.js";
import { MongooseUserRepository } from "./repositories/user.repository.js";

export const app = express();
type HelmetFactory = (options?: Readonly<HelmetOptions>) => RequestHandler;
const helmet = createRequire(import.meta.url)("helmet") as HelmetFactory;

export const API_RATE_LIMIT_RESPONSE = {
  error: { code: "RATE_LIMITED", message: "Too many requests. Please wait a moment and try again." },
};

export function createApiRateLimiter(limit = 100, windowMs = 60_000) {
  return rateLimit({ windowMs, limit, standardHeaders: "draft-7", legacyHeaders: false, message: API_RATE_LIMIT_RESPONSE });
}

app.disable("x-powered-by");
app.use(helmet());
app.use(cors({ origin: env.CLIENT_ORIGIN, credentials: true }));
app.use(cookieParser());
app.use(express.json({ limit: "16kb" }));
// Browser E2E journeys intentionally make many authenticated requests from one test IP.
app.use(createApiRateLimiter(env.NODE_ENV === "test" ? 1_000 : 100));

app.use("/api/health", healthRouter);
app.use("/api/docs", docsRouter);
app.use("/api/auth", authRouter);
app.use("/api/admin", adminRouter);
app.use("/api/tickets", ticketRouter);
app.use("/api/customer", customerRouter);
app.use(notFound);
app.use(errorHandler);

// Vercel invokes an exported Express app without running src/server.ts.
const vercelApp = express();
vercelApp.disable("x-powered-by");
vercelApp.use(helmet());
vercelApp.use(cors({ origin: env.CLIENT_ORIGIN, credentials: true }));

let vercelInitialization: Promise<void> | undefined;

function initializeVercelInstance(): Promise<void> {
  if (!vercelInitialization) {
    vercelInitialization = (async () => {
      await connectToDatabase();
      await ensureInitialAdmin(new MongooseUserRepository(), {
        name: env.INITIAL_ADMIN_NAME,
        email: env.INITIAL_ADMIN_EMAIL,
        password: env.INITIAL_ADMIN_PASSWORD,
      });
    })().catch((error: unknown) => {
      vercelInitialization = undefined;
      throw error;
    });
  }
  return vercelInitialization;
}

vercelApp.use((request, response, next) => {
  // Liveness does not depend on MongoDB. Readiness reports an unavailable
  // database after initialization fails, without exposing connection details.
  if (request.path === "/api/health" || request.path === "/api/health/") {
    app(request, response, next);
    return;
  }

  void initializeVercelInstance()
    .then(() => app(request, response, next))
    .catch((error: unknown) => {
      console.error("Vercel API initialization failed", safeMongoConnectionError(error));
      if (request.path === "/api/health/ready") {
        response.status(503).json({ status: "not_ready", dependencies: { database: "unavailable" } });
        return;
      }
      response.status(503).json({
        error: { code: "SERVICE_UNAVAILABLE", message: "Service is temporarily unavailable." },
      });
    });
});

// Vercel detects src/app.ts and invokes this export as an Express function.
export default vercelApp;
