"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useState } from "react";
import { useAuth } from "@/features/auth/auth-context";
import { useToast } from "@/components/layout/toast-provider";
import { Button } from "@/components/ui/button";

export function AppShell({ children }: { children: React.ReactNode }) {
  const { user, logout } = useAuth();
  const { notify } = useToast();
  const router = useRouter();
  const pathname = usePathname();
  const [menuOpen, setMenuOpen] = useState(false);
  const [signingOut, setSigningOut] = useState(false);

  async function handleLogout() {
    setSigningOut(true);
    try {
      await logout();
      notify("You have signed out.");
      router.replace("/login");
    } catch (error) {
      notify(error instanceof Error ? error.message : "Could not sign out. Try again.", "error");
    } finally {
      setSigningOut(false);
    }
  }

  const active = (path: string) => pathname === path || pathname.startsWith(`${path}/`);
  const home = user?.role === "admin" ? "/admin" : user?.role === "customer" ? "/customer" : "/agent";
  return (
    <div className="app-shell">
      <aside className={`sidebar ${menuOpen ? "sidebar-open" : ""}`}>
        <Link href={home} className="brand-lockup" onClick={() => setMenuOpen(false)}>
          <span className="brand-mark" aria-hidden="true">M</span>
          <span><strong>Mission</strong><small>SUSTAINABILITY</small></span>
        </Link>
        <div className="workspace-label">{user?.role === "customer" ? "MY ACCOUNT" : "WORKSPACE"}</div>
        <nav className="side-nav" aria-label="Main navigation">
          {user?.role === "customer" ? <Link href="/customer" className={active("/customer") ? "nav-link nav-link-active" : "nav-link"} onClick={() => setMenuOpen(false)}>
            <span aria-hidden="true">▦</span> My tickets
          </Link> : <Link href="/agent" className={active("/agent") || active("/dashboard") ? "nav-link nav-link-active" : "nav-link"} onClick={() => setMenuOpen(false)}>
            <span aria-hidden="true">▦</span> Ticket queue
          </Link>}
          {user?.role === "admin" && <Link href="/admin" className={active("/admin") ? "nav-link nav-link-active" : "nav-link"} onClick={() => setMenuOpen(false)}>
            <span aria-hidden="true">◫</span> Analytics & team
          </Link>}
        </nav>
        <div className="sidebar-bottom">
          {user?.role !== "customer" && <Link href="/" className="nav-link"><span aria-hidden="true">↗</span> Customer portal</Link>}
          <div className="profile-card">
            <span className="avatar">{user?.name.slice(0, 1).toUpperCase()}</span>
            <span className="profile-copy"><strong>{user?.name}</strong><small>{user?.role === "admin" ? "Administrator" : user?.role === "customer" ? "Customer" : "Support agent"}</small></span>
            <Button variant="quiet" className="logout-button" type="button" disabled={signingOut} onClick={() => void handleLogout()} aria-label="Sign out" title="Sign out">↗</Button>
          </div>
        </div>
      </aside>
      <div className="shell-main">
        <header className="mobile-header">
          <Link href={home} className="brand-lockup"><span className="brand-mark">M</span><strong>Mission Support</strong></Link>
          <button type="button" className="mobile-menu-button" aria-label="Toggle navigation" aria-expanded={menuOpen} onClick={() => setMenuOpen((open) => !open)}>☰</button>
        </header>
        <main className="content-area">{children}</main>
      </div>
    </div>
  );
}
