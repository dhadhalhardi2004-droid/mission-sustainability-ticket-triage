import type { ReactNode } from "react";
import { AppShell } from "@/components/layout/app-shell";
import { RouteGuard } from "@/components/layout/route-guard";

export default function AdminLayout({ children }: { children: ReactNode }) {
  return <RouteGuard role="admin"><AppShell>{children}</AppShell></RouteGuard>;
}
