"use client";

import { useEffect, useState, type FormEvent } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { useAuth } from "@/features/auth/auth-context";
import { Button } from "@/components/ui/button";
import { InlineAlert } from "@/components/ui/feedback";

export function LoginForm() {
  const { login, user, isLoading } = useAuth();
  const router = useRouter();
  const searchParams = useSearchParams();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  useEffect(() => {
    if (user) router.replace(user.role === "admin" ? "/admin" : "/dashboard");
  }, [router, user]);

  if (!isLoading && user) {
    return <div className="page-loading" role="status"><span className="spinner" />Opening your workspace…</div>;
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    setIsSubmitting(true);
    try {
      await login(email.trim(), password);
      const destination = searchParams.get("next");
      router.replace(destination?.startsWith("/") && !destination.startsWith("//") ? destination : "/dashboard");
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "Sign in failed. Check your details and try again.");
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <form className="form-stack login-form" onSubmit={(event) => void submit(event)}>
      {error && <InlineAlert>{error}</InlineAlert>}
      <label className="field"><span>Work email</span><input type="email" required autoComplete="username" value={email} onChange={(event) => setEmail(event.target.value)} placeholder="name@company.com" /></label>
      <label className="field"><span>Password</span><input type="password" required autoComplete="current-password" value={password} onChange={(event) => setPassword(event.target.value)} placeholder="Enter your password" /></label>
      <Button type="submit" disabled={isSubmitting || isLoading}>{isSubmitting ? <><span className="button-spinner" />Signing in…</> : "Sign in to your workspace"}</Button>
      <p className="form-note">Access is managed by your administrator. Contact them if you need an account.</p>
    </form>
  );
}
