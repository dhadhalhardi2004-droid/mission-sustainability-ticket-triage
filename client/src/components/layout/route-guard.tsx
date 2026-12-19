"use client";

import { useEffect, type ReactNode } from "react";
import { usePathname, useRouter } from "next/navigation";
import { canAccessRole, roleHomePath } from "@/lib/validation";
import { useAuth } from "@/features/auth/auth-context";
import type { UserRole } from "@/types/api";

export function RouteGuard({ children, role = "agent" }: { children: ReactNode; role?: UserRole }) {
  const { user, isLoading } = useAuth();
  const router = useRouter();
  const pathname = usePathname();

  useEffect(() => {
    if (isLoading) return;
    if (!user) router.replace(`/login?next=${encodeURIComponent(pathname)}`);
    else if (!canAccessRole(user.role, role)) router.replace(roleHomePath(user.role));
  }, [isLoading, pathname, role, router, user]);

  if (isLoading || !user || !canAccessRole(user.role, role)) {
    return <div className="page-loading" role="status"><span className="spinner" />Checking your secure session…</div>;
  }
  return children;
}
