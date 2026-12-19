export type VercelInitializationStep =
  | "env_validation"
  | "database_connection"
  | "admin_bootstrap"
  | "load_routes";

const secretEnvironmentNames = [
  "JWT_SECRET",
  "MONGODB_URI",
  "AI_API_KEY",
  "INITIAL_ADMIN_PASSWORD",
  "SMTP_PASSWORD",
  "SMTP_USER",
] as const;

const knownEnvironmentNames = [
  "NODE_ENV", "PORT", "CLIENT_ORIGIN", "MONGODB_URI", "MONGODB_SERVER_SELECTION_TIMEOUT_MS",
  "JWT_SECRET", "JWT_ACCESS_TOKEN_TTL_SECONDS", "COOKIE_SAME_SITE", "INITIAL_ADMIN_NAME",
  "INITIAL_ADMIN_EMAIL", "INITIAL_ADMIN_PASSWORD", "AI_PROVIDER", "AI_API_KEY", "AI_MODEL",
  "AI_TIMEOUT_MS", "AI_MAX_ATTEMPTS", "GOOGLE_CLIENT_ID", "SMTP_HOST", "SMTP_PORT",
  "SMTP_SECURE", "SMTP_USER", "SMTP_PASSWORD", "SMTP_FROM", "OTP_TTL_SECONDS",
  "OTP_RESEND_COOLDOWN_SECONDS",
] as const;

const knownErrorCodes = new Set([
  "ETIMEDOUT", "ESOCKETTIMEDOUT", "ECONNREFUSED", "ECONNRESET", "ENOTFOUND", "EAI_AGAIN",
  "ECONNABORTED", "ERR_MODULE_NOT_FOUND", "MODULE_NOT_FOUND", "ERR_PACKAGE_PATH_NOT_EXPORTED",
  "ERR_REQUIRE_ESM", "ERR_INVALID_ARG_TYPE", "ERR_INVALID_URL",
]);

function safeErrorCode(value: unknown): string | null {
  if (typeof value === "number" && Number.isInteger(value) && value >= 0 && value <= 99999) return String(value);
  if (typeof value !== "string") return null;
  return knownErrorCodes.has(value) ? value : null;
}

function sanitizeMessage(message: string): string {
  let sanitized = message.replace(/[\r\n\t]+/g, " ").trim();
  for (const name of secretEnvironmentNames) {
    const value = process.env[name];
    if (value) sanitized = sanitized.replaceAll(value, "[REDACTED]");
  }
  sanitized = sanitized
    .replace(/(mongodb(?:\+srv)?:\/\/)[^\s/@:]+(?::[^\s/@]*)?@/gi, "$1[REDACTED]@")
    .replace(/(https?:\/\/)[^/\s:@]+(?::[^/\s@]*)?@/gi, "$1[REDACTED]@")
    .replace(/([?&](?:password|passwd|pwd|token|secret|api[_-]?key|access[_-]?token|refresh[_-]?token)=)[^&#\s]*/gi, "$1[REDACTED]")
    .replace(/\bBearer\s+[^\s,;]+/gi, "Bearer [REDACTED]")
    .replace(/\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b/gi, "[REDACTED_EMAIL]");
  return sanitized.slice(0, 400);
}

export function safeVercelInitializationError(step: VercelInitializationStep, error: unknown) {
  const source = typeof error === "object" && error !== null ? error as { name?: unknown; code?: unknown; message?: unknown } : {};
  const name = typeof source.name === "string" && /^[A-Za-z][A-Za-z0-9_.]{0,79}$/.test(source.name)
    ? source.name
    : "Error";
  const message = typeof source.message === "string" ? source.message : "Unknown initialization error";
  const environmentVariables = step === "env_validation"
    ? knownEnvironmentNames.filter((variable) => message.includes(variable))
    : [];
  const missingEnvironmentVariables = step === "admin_bootstrap" && message.includes("No administrator exists")
    ? ["INITIAL_ADMIN_EMAIL", "INITIAL_ADMIN_PASSWORD"]
    : [];

  return {
    step,
    errorName: name,
    errorCode: safeErrorCode(source.code),
    message: sanitizeMessage(message),
    ...(environmentVariables.length ? { environmentVariables } : {}),
    ...(missingEnvironmentVariables.length ? { missingEnvironmentVariables } : {}),
  };
}
