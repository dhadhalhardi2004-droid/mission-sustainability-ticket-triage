import { apiRequest } from "@/lib/api-client";
import type { User } from "@/types/api";

interface AuthResponse { user: User; csrfToken: string; }

export const authService = {
  login(email: string, password: string): Promise<AuthResponse> {
    return apiRequest<AuthResponse>("/auth/login", { method: "POST", body: JSON.stringify({ email, password }) });
  },
  me(): Promise<AuthResponse> {
    return apiRequest<AuthResponse>("/auth/me");
  },
  logout(csrfToken: string): Promise<{ message: string }> {
    return apiRequest<{ message: string }>("/auth/logout", {
      method: "POST",
      headers: { "X-CSRF-Token": csrfToken },
    });
  },
};
