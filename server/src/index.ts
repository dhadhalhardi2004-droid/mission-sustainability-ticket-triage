import cors from "cors";
import express from "express";
import * as helmetModule from "helmet";
import { app } from "./app.js";
import { env } from "./config/env.js";
import { connectToDatabase, safeMongoConnectionError } from "./config/database.js";
import { ensureInitialAdmin } from "./services/auth.service.js";
import { MongooseUserRepository } from "./repositories/user.repository.js";

const vercelApp = express();
vercelApp.disable("x-powered-by");
vercelApp.use(helmetModule.default());
vercelApp.use(cors({ origin: env.CLIENT_ORIGIN, credentials: true }));

let initialization: Promise<void> | undefined;

function initializeVercelInstance(): Promise<void> {
  if (!initialization) {
    initialization = (async () => {
      await connectToDatabase();
      await ensureInitialAdmin(new MongooseUserRepository(), {
        name: env.INITIAL_ADMIN_NAME,
        email: env.INITIAL_ADMIN_EMAIL,
        password: env.INITIAL_ADMIN_PASSWORD,
      });
    })().catch((error: unknown) => {
      initialization = undefined;
      throw error;
    });
  }
  return initialization;
}

vercelApp.use((request, response, next) => {
  // Liveness does not depend on MongoDB. Readiness goes through initialization
  // and reports a safe 503 if the database cannot be reached.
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

// Vercel detects src/index.ts as an Express entry point and invokes this app
// as a function; the standalone src/server.ts keeps its normal HTTP listener.
export default vercelApp;
