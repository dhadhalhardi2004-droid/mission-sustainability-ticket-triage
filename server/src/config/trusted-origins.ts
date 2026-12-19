const deployedFrontendOrigin = "https://mission-sustainability-ticket-triag-fawn.vercel.app";

export function isTrustedClientOrigin(
  origin: string | undefined,
  configuredClientOrigin = process.env.CLIENT_ORIGIN ?? "http://localhost:3000",
): boolean {
  if (!origin) return false;
  try {
    const normalizedOrigin = new URL(origin).origin;
    return normalizedOrigin === deployedFrontendOrigin
      || normalizedOrigin === new URL(configuredClientOrigin).origin;
  } catch {
    return false;
  }
}
