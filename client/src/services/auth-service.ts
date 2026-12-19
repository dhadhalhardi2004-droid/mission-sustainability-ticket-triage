import { apiRequest } from "@/lib/api-client";
import type { User } from "@/types/api";

interface AuthResponse { user: User; csrfToken: string; }

export const authService = {
  login(email: string, password: string): Promise<AuthResponse> {
    return apiRequest<AuthResponse>("/auth/login", { method: "POST", body: JSON.stringify({ email, password }) });
  },
  requestEmailOtp(email: string, name: string): Promise<{ message: string }> {
    return apiRequest<{ message: string }>("/auth/otp/request", { method: "POST", body: JSON.stringify({ email, name }) });
  },
  verifyEmailOtp(email: string, code: string): Promise<AuthResponse> {
    return apiRequest<AuthResponse>("/auth/otp/verify", { method: "POST", body: JSON.stringify({ email, code }) });
  },
  googleNonce(): Promise<{ nonce: string }> {
    return apiRequest<{ nonce: string }>("/auth/google/nonce");
  },
  loginWithGoogle(credential: string, nonce: string): Promise<AuthResponse> {
    return apiRequest<AuthResponse>("/auth/google", { method: "POST", body: JSON.stringify({ credential, nonce }) });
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
