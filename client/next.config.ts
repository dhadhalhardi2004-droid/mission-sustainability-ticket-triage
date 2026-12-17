import type { NextConfig } from "next";
import { resolve } from "node:path";

const nextConfig: NextConfig = {
  outputFileTracingRoot: resolve(process.cwd(), ".."),
  eslint: { ignoreDuringBuilds: true },
};

export default nextConfig;
