import { randomBytes } from "node:crypto";

process.env.NODE_ENV = "test";
process.env.JWT_SECRET ??= randomBytes(32).toString("hex");
// Keep application-level public ticket tests deterministic and prevent real or paid provider calls.
process.env.AI_API_KEY = "";
