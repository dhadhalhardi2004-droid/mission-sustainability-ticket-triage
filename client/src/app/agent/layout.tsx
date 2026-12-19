import type { ReactNode } from "react";
import { AppShell } from "@/components/layout/app-shell";
import { RouteGuard } from "@/components/layout/route-guard";

export default function AgentLayout({ children }: { children: ReactNode }) {
  return <RouteGuard role="agent"><AppShell>{children}</AppShell></RouteGuard>;
}
