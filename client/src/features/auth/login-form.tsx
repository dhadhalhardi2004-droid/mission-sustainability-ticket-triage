"use client";

import Script from "next/script";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { useAuth } from "@/features/auth/auth-context";
import { Button } from "@/components/ui/button";
import { InlineAlert } from "@/components/ui/feedback";
import { postLoginPath } from "@/lib/validation";
import { authService } from "@/services/auth-service";

interface GoogleCredentialResponse { credential?: string; }
interface GoogleIdentityApi {
  initialize(options: { client_id: string; nonce: string; callback(response: GoogleCredentialResponse): void }): void;
  renderButton(element: HTMLElement, options: { theme: "outline"; size: "large"; width: number; text: "continue_with" }): void;
}

declare global {
  interface Window { google?: { accounts: { id: GoogleIdentityApi } }; }
}

const googleClientId = process.env.NEXT_PUBLIC_GOOGLE_CLIENT_ID;

function GoogleSignInButton({ onCredential, disabled }: { onCredential(credential: string, nonce: string): Promise<boolean>; disabled: boolean }) {
  const root = useRef<HTMLDivElement>(null);
  const callback = useRef(onCredential);
  const initialized = useRef(false);
  const initializing = useRef(false);
  const nonce = useRef<string | null>(null);
  const [setupError, setSetupError] = useState<string | null>(null);
  callback.current = onCredential;

  async function initializeGoogleButton() {
    const google = window.google?.accounts.id;
    if (!google || !googleClientId || !root.current || initialized.current || initializing.current) return;
    initializing.current = true;
    try {
      nonce.current = (await authService.googleNonce()).nonce;
      google.initialize({
        client_id: googleClientId,
        nonce: nonce.current,
        callback: (response) => {
          const currentNonce = nonce.current;
          if (!response.credential || !currentNonce) return;
          void callback.current(response.credential, currentNonce).then((success) => {
            if (success) return;
            nonce.current = null;
            initialized.current = false;
            root.current?.replaceChildren();
            void initializeGoogleButton();
          });
        },
      });
      if (root.current) {
        google.renderButton(root.current, { theme: "outline", size: "large", width: 360, text: "continue_with" });
        initialized.current = true;
        setSetupError(null);
      }
    } catch {
      setSetupError("Google sign-in could not be prepared. Please try again later.");
    } finally {
      initializing.current = false;
    }
  }

  if (!googleClientId) {
    return <p className="form-note">Google sign-in is not configured. An administrator must add the web client ID.</p>;
  }

  return <>
    <Script src="https://accounts.google.com/gsi/client" strategy="afterInteractive" onLoad={() => { void initializeGoogleButton(); }} onReady={() => { void initializeGoogleButton(); }} />
    <div ref={root} aria-label="Continue with Google" className={disabled ? "google-signin-disabled" : "google-signin"} />
    {setupError && <p role="status" className="form-note">{setupError}</p>}
  </>;
}

export function LoginForm() {
  const { login, requestEmailOtp, verifyEmailOtp, loginWithGoogle, user, isLoading } = useAuth();
  const router = useRouter();
  const [mode, setMode] = useState<"email" | "password">("email");
  const [email, setEmail] = useState("");
  const [name, setName] = useState("");
  const [password, setPassword] = useState("");
  const [code, setCode] = useState("");
  const [otpRequested, setOtpRequested] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  useEffect(() => {
    if (user) void router.replace(postLoginPath(user.role, new URLSearchParams(window.location.search).get("next")));
  }, [router, user]);

  async function finishLogin(action: () => Promise<void>): Promise<boolean> {
    setError(null);
    setMessage(null);
    setIsSubmitting(true);
    try {
      await action();
      return true;
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "Sign in failed. Please try again.");
      return false;
    } finally {
      setIsSubmitting(false);
    }
  }

  async function requestCode(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    await finishLogin(async () => {
      await requestEmailOtp(email.trim(), name.trim());
      setOtpRequested(true);
      setMessage("If this address can use email sign-in, a code has been sent. Check your inbox.");
    });
  }

  async function submitCode(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    await finishLogin(() => verifyEmailOtp(email.trim(), code.trim()));
  }

  async function submitPassword(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    await finishLogin(() => login(email.trim(), password));
  }

  if (!isLoading && user) {
    return <div className="page-loading" role="status"><span className="spinner" />Opening your workspace…</div>;
  }

  return <div className="form-stack login-form">
    {error && <InlineAlert>{error}</InlineAlert>}
    {message && <p role="status" className="inline-success">{message}</p>}

    <div className="auth-mode-switch" role="tablist" aria-label="Sign-in method">
      <button type="button" role="tab" aria-selected={mode === "email"} onClick={() => { setMode("email"); setError(null); }}>Customer or agent</button>
      <button type="button" role="tab" aria-selected={mode === "password"} onClick={() => { setMode("password"); setError(null); }}>Admin password</button>
    </div>

    {mode === "email" ? <>
      <form className="form-stack" onSubmit={(event) => void (otpRequested ? submitCode(event) : requestCode(event))}>
        {!otpRequested && <label className="field"><span>Your name</span><input required autoComplete="name" maxLength={120} value={name} onChange={(event) => setName(event.target.value)} placeholder="Full name" /></label>}
        <label className="field"><span>Email address</span><input type="email" required autoComplete="email" maxLength={254} value={email} onChange={(event) => setEmail(event.target.value)} placeholder="name@example.com" /></label>
        {otpRequested && <label className="field"><span>Email verification code</span><input required inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]{6}" minLength={6} maxLength={6} value={code} onChange={(event) => setCode(event.target.value.replace(/\D/g, "").slice(0, 6))} placeholder="6-digit code" /></label>}
        <Button type="submit" disabled={isSubmitting || isLoading}>{isSubmitting ? <><span className="button-spinner" />Please wait…</> : otpRequested ? "Verify code and continue" : "Email me a sign-in code"}</Button>
        {otpRequested && <button className="text-button" type="button" disabled={isSubmitting} onClick={() => { setOtpRequested(false); setCode(""); setMessage(null); }}>Use a different email address</button>}
        <p className="form-note">Approved agents can sign in with their account email. New verified email accounts become customers.</p>
      </form>
      <div className="auth-divider"><span>or</span></div>
      <GoogleSignInButton disabled={isSubmitting} onCredential={(credential, nonce) => finishLogin(() => loginWithGoogle(credential, nonce))} />
    </> : <form className="form-stack" onSubmit={(event) => void submitPassword(event)}>
      <label className="field"><span>Account email</span><input type="email" required autoComplete="username" maxLength={254} value={email} onChange={(event) => setEmail(event.target.value)} placeholder="name@company.com" /></label>
      <label className="field"><span>Password</span><input type="password" required autoComplete="current-password" value={password} onChange={(event) => setPassword(event.target.value)} placeholder="Enter your password" /></label>
      <Button type="submit" disabled={isSubmitting || isLoading}>{isSubmitting ? <><span className="button-spinner" />Signing in…</> : "Sign in with password"}</Button>
      <p className="form-note">Admin accounts use their existing email and password. There is no public admin registration.</p>
    </form>}
  </div>;
}
