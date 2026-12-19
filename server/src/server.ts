import { app } from "./app-core.js";
import { closeDatabaseConnection, connectToDatabase, safeMongoConnectionError } from "./config/database.js";
import { env } from "./config/env.js";
import { MongooseUserRepository } from "./repositories/user.repository.js";
import { ensureInitialAdmin } from "./services/auth.service.js";
import { ticketService } from "./routes/ticket.routes.js";
import { TicketTriageRecoveryWorker } from "./services/ticket-triage-recovery.service.js";
import type { Server } from "node:http";

let server: Server | undefined;
let shutdownInProgress: Promise<void> | undefined;
const triageRecoveryWorker = new TicketTriageRecoveryWorker(ticketService.triageRecovery);

function closeHttpServer(httpServer: Server): Promise<void> {
  if (!httpServer.listening) return Promise.resolve();
  return new Promise((resolve, reject) => {
    httpServer.close((error) => (error ? reject(error) : resolve()));
  });
}

function shutdown(signal: NodeJS.Signals): Promise<void> {
  if (shutdownInProgress) return shutdownInProgress;

  shutdownInProgress = (async () => {
    console.info(`${signal} received; shutting down services`);
    let failed = false;
    const close = async (label: string, operation: () => Promise<void>) => {
      try { await operation(); }
      catch (error) {
        failed = true;
        console.error(label, safeMongoConnectionError(error));
      }
    };
    await close("Triage recovery worker shutdown failed", () => triageRecoveryWorker.stop());
    if (server) await close("HTTP server shutdown failed", () => closeHttpServer(server!));
    await close("Database shutdown failed", closeDatabaseConnection);
    if (failed) process.exitCode = 1;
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

    triageRecoveryWorker.start();
    server = app.listen(env.PORT, () => {
      console.info(`API listening on port ${env.PORT} (${env.NODE_ENV})`);
    });
    server.on("error", (error) => {
      const safeCodes = new Set(["EADDRINUSE", "EACCES", "EADDRNOTAVAIL", "EMFILE", "ENFILE"]);
      const code = "code" in error && typeof error.code === "string" && safeCodes.has(error.code) ? error.code : undefined;
      console.error("HTTP server failed", code ? { code } : { category: "server_error" });
      process.exitCode = 1;
      void shutdown("SIGTERM");
    });
  } catch (error) {
    console.error("API startup failed", safeMongoConnectionError(error));
    process.exitCode = 1;
    try { await closeDatabaseConnection(); }
    catch (closeError) { console.error("Database cleanup after startup failure failed", safeMongoConnectionError(closeError)); }
  }
}

void startServer();
