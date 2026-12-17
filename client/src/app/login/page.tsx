import Link from "next/link";
import { Suspense } from "react";
import { LoginForm } from "@/features/auth/login-form";

export default function LoginPage() {
  return <main className="login-page"><Link href="/" className="brand-lockup"><span className="brand-mark">M</span><span><strong>Mission</strong><small>SUSTAINABILITY</small></span></Link>
    <section className="login-card"><span className="login-mark">↗</span><p className="eyebrow">TEAM ACCESS</p><h1>Welcome back</h1><p className="login-intro">Sign in to open your support workspace.</p><Suspense fallback={<div className="page-loading"><span className="spinner" />Loading sign in…</div>}><LoginForm /></Suspense></section>
    <Link className="login-return" href="/">← Return to customer support</Link>
  </main>;
}
