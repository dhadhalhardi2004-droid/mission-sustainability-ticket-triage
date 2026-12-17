import type { ReactNode } from "react";

export function InlineAlert({ children, tone = "error" }: { children: ReactNode; tone?: "error" | "success" | "info" }) {
  return <div className={`alert alert-${tone}`} role={tone === "error" ? "alert" : "status"}>{children}</div>;
}

export function EmptyState({ title, description, action }: { title: string; description: string; action?: ReactNode }) {
  return <div className="empty-state"><span className="empty-icon" aria-hidden="true">✳</span><h3>{title}</h3><p>{description}</p>{action}</div>;
}

export function LoadingBlock({ label = "Loading" }: { label?: string }) {
  return <div className="loading-block" role="status"><span className="spinner" />{label}…</div>;
}
