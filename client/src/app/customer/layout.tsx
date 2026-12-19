import type { ReactNode } from "react";
import { AppShell } from "@/components/layout/app-shell";
import { RouteGuard } from "@/components/layout/route-guard";

export default function CustomerLayout({ children }: { children: ReactNode }) {
  return <RouteGuard role="customer"><AppShell>{children}</AppShell></RouteGuard>;
}
