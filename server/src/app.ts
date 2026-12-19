import cors from "cors";
import express from "express";
import type { RequestHandler } from "express";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { isTrustedClientOrigin } from "./config/trusted-origins.js";
import { safeVercelInitializationError, type VercelInitializationStep } from "./utils/safe-initialization-error.js";

const vercelApp = express();
const corsOptions: Parameters<typeof cors>[0] = {
  origin: (origin, callback) => callback(null, !origin || isTrustedClientOrigin(origin)),
  credentials: true,
};

vercelApp.disable("x-powered-by");
vercelApp.use(cors(corsOptions));

const healthResponse = { status: "ok", service: "mission-sustainability-api" };
vercelApp.get(["/", "/health", "/api/health", "/api/health/"], (_request, response) => {
  response.json(healthResponse);
});

let applicationPromise: Promise<RequestHandler> | undefined;

function loadApplication(): Promise<RequestHandler> {
  if (!applicationPromise) {
    let initializationStep: VercelInitializationStep = "env_validation";
    applicationPromise = (async () => {
      // Keep configuration validation and database initialization out of module
      // startup so root health and CORS preflight remain available on Vercel.
      const { env } = await import("./config/env.js");
      initializationStep = "database_connection";
      const { connectToDatabase } = await import("./config/database.js");
      await connectToDatabase();

      initializationStep = "admin_bootstrap";
      const { ensureInitialAdmin } = await import("./services/auth.service.js");
      const { MongooseUserRepository } = await import("./repositories/user.repository.js");
      await ensureInitialAdmin(new MongooseUserRepository(), {
        name: env.INITIAL_ADMIN_NAME,
        email: env.INITIAL_ADMIN_EMAIL,
        password: env.INITIAL_ADMIN_PASSWORD,
      });

      initializationStep = "load_routes";
      const compiledAppCore = pathToFileURL(resolve(process.cwd(), "dist/app-core.js")).href;
      const { app } = await import(compiledAppCore);
      return app;
    })().catch((error: unknown) => {
      console.error("Vercel API initialization failed", safeVercelInitializationError(initializationStep, error));
      applicationPromise = undefined;
      throw error;
    });
  }
  return applicationPromise;
}

vercelApp.use((request, response, next) => {
  void loadApplication()
    .then((application) => application(request, response, next))
    .catch(() => {
      if (request.path === "/api/health/ready") {
        response.status(503).json({ status: "not_ready", dependencies: { database: "unavailable" } });
        return;
      }
      response.status(503).json({
        error: { code: "SERVICE_UNAVAILABLE", message: "Service is temporarily unavailable." },
      });
    });
});

// Vercel detects src/app.ts and invokes this lightweight Express handler.
export default vercelApp;
