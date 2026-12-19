"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import type { ReactNode } from "react";
import { authService } from "@/services/auth-service";
import type { User } from "@/types/api";

interface AuthContextValue {
  user: User | null;
  csrfToken: string | null;
  isLoading: boolean;
  login(email: string, password: string): Promise<void>;
  requestEmailOtp(email: string, name: string): Promise<void>;
  verifyEmailOtp(email: string, code: string): Promise<void>;
  loginWithGoogle(credential: string, nonce: string): Promise<void>;
  logout(): Promise<void>;
  refreshSession(): Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [csrfToken, setCsrfToken] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(true);

  const refreshSession = useCallback(async () => {
    try {
      const session = await authService.me();
      setUser(session.user);
      setCsrfToken(session.csrfToken);
    } catch {
      setUser(null);
      setCsrfToken(null);
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => { void refreshSession(); }, [refreshSession]);

  useEffect(() => {
    const expireSession = () => {
      setUser(null);
      setCsrfToken(null);
      setIsLoading(false);
    };
    window.addEventListener("mission:session-expired", expireSession);
    return () => window.removeEventListener("mission:session-expired", expireSession);
  }, []);

  const login = useCallback(async (email: string, password: string) => {
    const session = await authService.login(email, password);
    setUser(session.user);
    setCsrfToken(session.csrfToken);
  }, []);

  const applySession = useCallback((session: { user: User; csrfToken: string }) => {
    setUser(session.user);
    setCsrfToken(session.csrfToken);
  }, []);
  const requestEmailOtp = useCallback(async (email: string, name: string) => {
    await authService.requestEmailOtp(email, name);
  }, []);
  const verifyEmailOtp = useCallback(async (email: string, code: string) => {
    applySession(await authService.verifyEmailOtp(email, code));
  }, [applySession]);
  const loginWithGoogle = useCallback(async (credential: string, nonce: string) => {
    applySession(await authService.loginWithGoogle(credential, nonce));
  }, [applySession]);

  const logout = useCallback(async () => {
    if (csrfToken) await authService.logout(csrfToken);
    setUser(null);
    setCsrfToken(null);
  }, [csrfToken]);

  const value = useMemo(() => ({ user, csrfToken, isLoading, login, requestEmailOtp, verifyEmailOtp, loginWithGoogle, logout, refreshSession }), [
    user, csrfToken, isLoading, login, requestEmailOtp, verifyEmailOtp, loginWithGoogle, logout, refreshSession,
  ]);
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const context = useContext(AuthContext);
  if (!context) throw new Error("useAuth must be used within AuthProvider");
  return context;
}
