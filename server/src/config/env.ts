import { config as loadEnv } from "dotenv";
import { Buffer } from "node:buffer";
import { resolve } from "node:path";
import { z } from "zod";

loadEnv({ path: resolve(process.cwd(), "../.env") });

const optionalSecret = z.preprocess(
  (value) => (typeof value === "string" && value.trim() === "" ? undefined : value),
  z.string().min(12).max(72).refine((value) => Buffer.byteLength(value, "utf8") <= 72).optional(),
);

const environmentSchema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  PORT: z.coerce.number().int().min(1).max(65535).default(4000),
  CLIENT_ORIGIN: z.string().url().default("http://localhost:3000"),
  MONGODB_URI: z.string().min(1).default("mongodb://127.0.0.1:27017/mission_sustainability"),
  MONGODB_SERVER_SELECTION_TIMEOUT_MS: z.coerce.number().int().min(1000).max(60000).default(5000),
  JWT_SECRET: z.string().min(32),
  JWT_ACCESS_TOKEN_TTL_SECONDS: z.coerce.number().int().min(60).max(86400).default(900),
  COOKIE_SAME_SITE: z.enum(["strict", "lax", "none"]).default("lax"),
  INITIAL_ADMIN_NAME: z.string().trim().min(1).max(120).default("System Administrator"),
  INITIAL_ADMIN_EMAIL: z.preprocess(
    (value) => (typeof value === "string" && value.trim() === "" ? undefined : value),
    z.email().transform((email) => email.trim().toLowerCase()).optional(),
  ),
  INITIAL_ADMIN_PASSWORD: optionalSecret,
  AI_PROVIDER: z.string().trim().min(1).default("openai"),
  AI_API_KEY: z.preprocess(
    (value) => (typeof value === "string" && value.trim() === "" ? undefined : value),
    z.string().min(1).optional(),
  ),
  AI_MODEL: z.string().trim().min(1).default("gpt-6.3-astra"),
  AI_TIMEOUT_MS: z.coerce.number().int().min(1000).max(30000).default(10000),
  AI_MAX_ATTEMPTS: z.coerce.number().int().min(1).max(2).default(2),
}).superRefine((values, context) => {
  if (Boolean(values.INITIAL_ADMIN_EMAIL) !== Boolean(values.INITIAL_ADMIN_PASSWORD)) {
    context.addIssue({
      code: "custom",
      message: "INITIAL_ADMIN_EMAIL and INITIAL_ADMIN_PASSWORD must be configured together",
      path: ["INITIAL_ADMIN_EMAIL"],
    });
  }
  if (values.COOKIE_SAME_SITE === "none" && values.NODE_ENV !== "production") {
    context.addIssue({
      code: "custom",
      message: "COOKIE_SAME_SITE=none requires production secure cookies",
      path: ["COOKIE_SAME_SITE"],
    });
  }
});

const parsed = environmentSchema.safeParse(process.env);

if (!parsed.success) {
  throw new Error(`Invalid environment configuration: ${parsed.error.message}`);
}

export const env = parsed.data;
