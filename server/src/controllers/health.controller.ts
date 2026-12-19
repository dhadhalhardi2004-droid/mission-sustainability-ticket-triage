import type { Request, Response } from "express";
import mongoose from "mongoose";

export function getHealth(_request: Request, response: Response): void {
  response.status(200).json({
    status: "ok",
    service: "mission-sustainability-api",
    timestamp: new Date().toISOString(),
    uptimeSeconds: Math.floor(process.uptime()),
  });
}

export async function probeMongoReadiness(): Promise<boolean> {
  const connection = mongoose.connection;
  if (connection.readyState !== 1 || !connection.db) return false;
  let timeout: NodeJS.Timeout | undefined;
  try {
    await Promise.race([
      connection.db.admin().ping(),
      new Promise<never>((_resolve, reject) => {
        timeout = setTimeout(() => reject(new Error("readiness_timeout")), 2_000);
        timeout.unref();
      }),
    ]);
    return true;
  } catch {
    return false;
  } finally {
    if (timeout) clearTimeout(timeout);
  }
}

export function createReadinessHandler(probe: () => Promise<boolean> = probeMongoReadiness) {
  return async (_request: Request, response: Response): Promise<void> => {
    let ready = false;
    try { ready = await probe(); } catch { ready = false; }
    if (!ready) {
      response.status(503).json({ status: "not_ready", dependencies: { database: "unavailable" } });
      return;
    }
    response.status(200).json({ status: "ready", dependencies: { database: "available" } });
  };
}
