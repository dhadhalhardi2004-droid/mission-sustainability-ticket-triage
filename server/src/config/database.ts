import mongoose from "mongoose";
import { env } from "./env.js";

const safeMongoErrorNames = new Set([
  "MongoServerSelectionError", "MongoNetworkError", "MongoNetworkTimeoutError",
  "MongoParseError", "MongoServerError", "MongoTopologyClosedError",
]);
const safeMongoErrorCodes = new Set([
  "ETIMEDOUT", "ESOCKETTIMEDOUT", "ECONNREFUSED", "ECONNRESET", "ENOTFOUND",
  "EAI_AGAIN", "ECONNABORTED", "ERR_TLS_CERT_ALTNAME_INVALID",
]);

export function safeMongoConnectionError(error: unknown): { category: string; code?: string; errorType?: string } {
  if (typeof error !== "object" || error === null) return { category: "unknown" };
  const source = error as { name?: unknown; code?: unknown };
  const errorType = typeof source.name === "string" && safeMongoErrorNames.has(source.name) ? source.name : undefined;
  const code = typeof source.code === "string" && safeMongoErrorCodes.has(source.code.toUpperCase())
    ? source.code.toUpperCase()
    : typeof source.code === "number" && Number.isInteger(source.code) && source.code >= 0 && source.code <= 99999
      ? String(source.code)
      : undefined;
  const category = code && ["ETIMEDOUT", "ESOCKETTIMEDOUT"].includes(code)
    ? "timeout"
    : code && ["ECONNREFUSED", "ECONNRESET", "ENOTFOUND", "EAI_AGAIN", "ECONNABORTED"].includes(code)
      ? "network"
      : errorType === "MongoParseError"
        ? "configuration"
        : errorType === "MongoServerSelectionError"
          ? "server_selection"
          : errorType === "MongoServerError" && code === "18"
            ? "authentication"
            : "database_error";
  return { category, ...(code ? { code } : {}), ...(errorType ? { errorType } : {}) };
}

mongoose.connection.on("connected", () => {
  console.info("MongoDB connection established");
});

mongoose.connection.on("disconnected", () => {
  console.warn("MongoDB connection lost");
});

mongoose.connection.on("error", (error: Error) => {
  console.error("MongoDB connection error", safeMongoConnectionError(error));
});

export async function connectToDatabase(uri = env.MONGODB_URI): Promise<void> {
  if (mongoose.connection.readyState === 1) return;

  await mongoose.connect(uri, {
    serverSelectionTimeoutMS: env.MONGODB_SERVER_SELECTION_TIMEOUT_MS,
  });
}

export async function closeDatabaseConnection(): Promise<void> {
  if (mongoose.connection.readyState !== 0) {
    await mongoose.disconnect();
  }
}
