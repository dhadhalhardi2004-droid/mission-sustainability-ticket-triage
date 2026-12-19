import Link from "next/link";
import { Suspense } from "react";
import { LoginForm } from "@/features/auth/login-form";

export default function LoginPage() {
  return <main className="login-page"><Link href="/" className="brand-lockup"><span className="brand-mark">M</span><span><strong>Mission</strong><small>SUSTAINABILITY</small></span></Link>
    <section className="login-card"><span className="login-mark">↗</span><p className="eyebrow">SECURE SIGN IN</p><h1>Welcome</h1><p className="login-intro">Customers and approved agents can use email verification or Google. Admins continue with their existing password.</p><Suspense fallback={<div className="page-loading"><span className="spinner" />Loading sign in…</div>}><LoginForm /></Suspense></section>
    <Link className="login-return" href="/">← Continue as a guest to submit a ticket</Link>
  </main>;
}
