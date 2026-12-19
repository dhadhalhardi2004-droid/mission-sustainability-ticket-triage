import type { NextConfig } from "next";
import { resolve } from "node:path";

const nextConfig: NextConfig = {
  outputFileTracingRoot: resolve(process.cwd(), ".."),
  distDir: process.env.E2E_NEXT_DIST_DIR ?? ".next",
  agentRules: false,
  experimental: { agentUpgrade: false },
};

export default nextConfig;
