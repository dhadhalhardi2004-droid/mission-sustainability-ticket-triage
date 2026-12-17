import { randomBytes } from "node:crypto";

process.env.NODE_ENV = "test";
process.env.JWT_SECRET ??= randomBytes(32).toString("hex");
