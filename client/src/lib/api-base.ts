const defaultApiBase = "http://localhost:4000/api";

export function normalizeApiBase(value: string | undefined): string {
  const base = (value?.trim() || defaultApiBase).replace(/\/+$/, "");
  return /\/api$/i.test(base) ? base : `${base}/api`;
}

export const apiBase = normalizeApiBase(process.env.NEXT_PUBLIC_API_URL);
