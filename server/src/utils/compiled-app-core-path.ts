import { existsSync } from "node:fs";
import { resolve } from "node:path";

export function resolveCompiledAppCorePath(
  projectRoot: string,
  fileExists: (path: string) => boolean = existsSync,
): string {
  const candidates = [
    resolve(projectRoot, "dist/app-core.js"),
    resolve(projectRoot, "server/dist/app-core.js"),
  ];
  return candidates.find(fileExists) ?? candidates[0]!;
}
