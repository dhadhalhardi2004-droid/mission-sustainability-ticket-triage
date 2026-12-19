import { apiBase } from "./api-base";

export class ApiError extends Error {
  constructor(message: string, public readonly status: number, public readonly code: string) {
    super(message);
    this.name = "ApiError";
  }
}

export async function apiRequest<T>(path: string, init: RequestInit = {}): Promise<T> {
  const headers = new Headers(init.headers);
  headers.set("Accept", "application/json");
  if (init.body !== undefined && !headers.has("Content-Type")) headers.set("Content-Type", "application/json");

  const response = await fetch(`${apiBase}${path}`, {
    ...init,
    credentials: "include",
    headers,
  });
  let payload: unknown;
  try {
    payload = await response.json();
  } catch {
    throw new ApiError("The server returned an unreadable response.", response.status, "INVALID_RESPONSE");
  }

  if (!response.ok) {
    const errorPayload = payload as { error?: { message?: string; code?: string } };
    if (response.status === 401 && !path.startsWith("/auth/") && typeof window !== "undefined") {
      window.dispatchEvent(new Event("mission:session-expired"));
    }
    throw new ApiError(
      errorPayload.error?.message ?? "The request could not be completed.",
      response.status,
      errorPayload.error?.code ?? "REQUEST_FAILED",
    );
  }
  return (payload as { data: T }).data;
}
