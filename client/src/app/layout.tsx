import type { Metadata } from "next";
import "./globals.css";
import { AuthProvider } from "@/features/auth/auth-context";
import { ToastProvider } from "@/components/layout/toast-provider";

export const metadata: Metadata = {
  title: "Mission Sustainability | Support",
  description: "Customer support and ticket triage workspace.",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en">
      <body><AuthProvider><ToastProvider>{children}</ToastProvider></AuthProvider></body>
    </html>
  );
}
