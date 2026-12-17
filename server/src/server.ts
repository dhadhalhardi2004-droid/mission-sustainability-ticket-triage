import { app } from "./app.js";
import { closeDatabaseConnection, connectToDatabase } from "./config/database.js";
import { env } from "./config/env.js";
import { MongooseUserRepository } from "./repositories/user.repository.js";
import { ensureInitialAdmin } from "./services/auth.service.js";
import type { Server } from "node:http";

let server: Server | undefined;
let shutdownInProgress: Promise<void> | undefined;

function closeHttpServer(httpServer: Server): Promise<void> {
  return new Promise((resolve, reject) => {
    httpServer.close((error) => (error ? reject(error) : resolve()));
  });
}

function shutdown(signal: NodeJS.Signals): Promise<void> {
  if (shutdownInProgress) return shutdownInProgress;

  shutdownInProgress = (async () => {
    console.info(`${signal} received; shutting down services`);
    try {
      if (server) await closeHttpServer(server);
      await closeDatabaseConnection();
    } catch (error) {
      console.error("Graceful shutdown failed", {
        message: error instanceof Error ? error.message : "Unknown shutdown error",
      });
      process.exitCode = 1;
    }
  })();

  return shutdownInProgress;
}

process.once("SIGINT", (signal) => void shutdown(signal));
process.once("SIGTERM", (signal) => void shutdown(signal));

async function startServer(): Promise<void> {
  try {
    await connectToDatabase();
    const initialAdminCreated = await ensureInitialAdmin(new MongooseUserRepository(), {
      name: env.INITIAL_ADMIN_NAME,
      email: env.INITIAL_ADMIN_EMAIL,
      password: env.INITIAL_ADMIN_PASSWORD,
    });
    if (initialAdminCreated) console.info("Initial administrator account created");
    if (shutdownInProgress) return;

    server = app.listen(env.PORT, () => {
      console.info(`API listening on port ${env.PORT} (${env.NODE_ENV})`);
    });
    server.on("error", (error) => {
      console.error("HTTP server failed", { message: error.message });
      process.exitCode = 1;
      void shutdown("SIGTERM");
    });
  } catch (error) {
    console.error("API startup failed", {
      message: error instanceof Error ? error.message : "Unknown startup error",
    });
    process.exitCode = 1;
    await closeDatabaseConnection();
  }
}

void startServer();
