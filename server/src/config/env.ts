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
  AI_PROVIDER: z.string().trim().min(1).default("gemini"),
  AI_API_KEY: z.preprocess(
    (value) => (typeof value === "string" && value.trim() === "" ? undefined : value),
    z.string().min(1).optional(),
  ),
  AI_MODEL: z.preprocess(
    (value) => (typeof value === "string" && value.trim() === "" ? undefined : value),
    z.string().trim().min(1).max(100).optional(),
  ),
  AI_TIMEOUT_MS: z.coerce.number().int().min(1000).max(30000).default(10000),
  AI_MAX_ATTEMPTS: z.coerce.number().int().min(1).max(2).default(2),
  GOOGLE_CLIENT_ID: z.preprocess((value) => (typeof value === "string" && value.trim() === "" ? undefined : value), z.string().trim().min(1).optional()),
  SMTP_HOST: z.preprocess((value) => (typeof value === "string" && value.trim() === "" ? undefined : value), z.string().trim().min(1).optional()),
  SMTP_PORT: z.coerce.number().int().min(1).max(65535).default(587),
  SMTP_SECURE: z.string().default("false").transform((value) => value === "true"),
  SMTP_USER: z.preprocess((value) => (typeof value === "string" && value.trim() === "" ? undefined : value), z.string().trim().min(1).optional()),
  SMTP_PASSWORD: z.preprocess(
    (value) => (typeof value === "string" && value.trim() === "" ? undefined : value),
    z.string().min(1).transform((password) => password.replace(/\s/g, "")).pipe(z.string().min(1).max(256)).optional(),
  ),
  SMTP_FROM: z.preprocess((value) => (typeof value === "string" && value.trim() === "" ? undefined : value), z.string().trim().email().optional()),
  OTP_TTL_SECONDS: z.coerce.number().int().min(60).max(900).default(600),
  OTP_RESEND_COOLDOWN_SECONDS: z.coerce.number().int().min(30).max(3600).default(60),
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
  if (Boolean(values.SMTP_HOST) !== Boolean(values.SMTP_FROM)) {
    context.addIssue({ code: "custom", message: "SMTP_HOST and SMTP_FROM must be configured together", path: ["SMTP_HOST"] });
  }
  if (Boolean(values.SMTP_USER) !== Boolean(values.SMTP_PASSWORD)) {
    context.addIssue({ code: "custom", message: "SMTP_USER and SMTP_PASSWORD must be configured together", path: ["SMTP_USER"] });
  }
  if ((values.SMTP_USER || values.SMTP_PASSWORD) && !values.SMTP_HOST) {
    context.addIssue({ code: "custom", message: "SMTP credentials require SMTP_HOST", path: ["SMTP_HOST"] });
  }
});

const parsed = environmentSchema.safeParse(process.env);

if (!parsed.success) {
  const fields = [...new Set(parsed.error.issues.map((issue) => issue.path.join(".")).filter(Boolean))];
  throw new Error(`Invalid environment configuration${fields.length ? ` for: ${fields.join(", ")}` : ""}`);
}

export const env = parsed.data;
