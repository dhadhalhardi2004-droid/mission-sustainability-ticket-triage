import assert from "node:assert/strict";
import { afterEach, test } from "node:test";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { AdminDashboard, MetricCard, TrendChart } from "@/features/analytics/admin-dashboard";
import { PublicTicketForm } from "@/features/tickets/public-ticket-form";
import { AuthProvider } from "@/features/auth/auth-context";
import { ToastProvider } from "@/components/layout/toast-provider";
import { authService } from "@/services/auth-service";
import { adminService } from "@/services/admin-service";
import { ticketListPath, ticketService } from "@/services/ticket-service";
import { ApiError, apiRequest } from "@/lib/api-client";
import { canAccessRole, formatPercentage, validateCustomerTicket } from "@/lib/validation";
import { createSubmissionGate } from "@/lib/submission-gate";
import type { User } from "@/types/api";

const originalFetch = globalThis.fetch;

afterEach(() => { globalThis.fetch = originalFetch; });

function mockFetch(handler: (input: RequestInfo | URL, init?: RequestInit) => Promise<Response>) {
  globalThis.fetch = handler as typeof fetch;
}

function jsonResponse(data: unknown, status = 200) {
  return new Response(JSON.stringify(data), { status, headers: { "Content-Type": "application/json" } });
}

const validSubmission = {
  customerName: "Taylor Green",
  customerEmail: "taylor@example.com",
  subject: "Package delivery question",
  message: "Could you help me check my order?",
};

test("public ticket validation accepts valid fields and rejects blanks, invalid email and overlong text", () => {
  assert.deepEqual(validateCustomerTicket(validSubmission), {});
  assert.equal(validateCustomerTicket({ ...validSubmission, customerName: "   " }).customerName, "Enter a name up to 120 characters.");
  assert.equal(validateCustomerTicket({ ...validSubmission, customerEmail: "invalid" }).customerEmail, "Enter a valid email address.");
  assert.ok(validateCustomerTicket({ ...validSubmission, message: "x".repeat(10001) }).message);
});

test("public form renders labeled customer fields and a clear submit action", () => {
  const markup = renderToStaticMarkup(<PublicTicketForm />);
  assert.match(markup, /Your name/);
  assert.match(markup, /Email address/);
  assert.match(markup, /Subject/);
  assert.match(markup, /How can we help\?/);
  assert.match(markup, /Send support request/);
});

test("public ticket API returns the generated ticket ID without requiring authentication", async () => {
  let capturedBody: unknown;
  mockFetch(async (_input, init) => {
    capturedBody = JSON.parse(String(init?.body));
    return jsonResponse({ data: { ticketId: "MS-20261218-AB12CD34" } }, 201);
  });
  const result = await ticketService.submit({ ...validSubmission, customerEmail: " TAYLOR@example.com " });
  assert.equal(result.ticketId, "MS-20261218-AB12CD34");
  assert.deepEqual(capturedBody, { ...validSubmission, customerEmail: " TAYLOR@example.com " });
});

test("submission gate prevents duplicate requests while one submission is pending", () => {
  const gate = createSubmissionGate();
  assert.equal(gate.acquire(), true);
  assert.equal(gate.acquire(), false);
  gate.release();
  assert.equal(gate.acquire(), true);
});

test("API client includes cookies and turns backend errors into a typed message", async () => {
  let requestInit: RequestInit | undefined;
  mockFetch(async (_input, init) => {
    requestInit = init;
    return jsonResponse({ error: { code: "RATE_LIMITED", message: "Please wait and try again." } }, 429);
  });
  await assert.rejects(apiRequest("/tickets"), (error: unknown) => {
    assert.ok(error instanceof ApiError);
    assert.equal(error.status, 429);
    assert.equal(error.message, "Please wait and try again.");
    return true;
  });
  assert.equal(requestInit?.credentials, "include");
});

test("login, current session and logout use cookie credentials and CSRF without exposing tokens", async () => {
  const calls: Array<{ url: string; init?: RequestInit }> = [];
  const user: User = { id: "user-1", name: "Riley Agent", email: "riley@example.com", role: "agent", isActive: true };
  mockFetch(async (input, init) => {
    const url = String(input);
    calls.push({ url, init });
    if (url.endsWith("/auth/login")) return jsonResponse({ data: { user, csrfToken: "csrf-value" } });
    if (url.endsWith("/auth/me")) return jsonResponse({ data: { user, csrfToken: "csrf-value" } });
    return jsonResponse({ data: { message: "Logged out" } });
  });

  const login = await authService.login(user.email, "example-password");
  const me = await authService.me();
  await authService.logout(me.csrfToken);
  assert.equal(login.user.email, user.email);
  assert.equal(me.csrfToken, "csrf-value");
  assert.equal(calls.every(({ init }) => init?.credentials === "include"), true);
  assert.deepEqual(JSON.parse(String(calls[0]?.init?.body)), { email: user.email, password: "example-password" });
  assert.equal(calls[2]?.init?.headers instanceof Headers ? calls[2]?.init?.headers.get("X-CSRF-Token") : (calls[2]?.init?.headers as Record<string, string>)?.["X-CSRF-Token"], "csrf-value");
  assert.equal(calls.some(({ init }) => init?.method === "GET" && String(init.body ?? "").includes("token")), false);
});

test("role checks allow admins into agent pages and reject agents from admin pages", () => {
  assert.equal(canAccessRole(null, "agent"), false);
  assert.equal(canAccessRole("agent", "agent"), true);
  assert.equal(canAccessRole("admin", "agent"), true);
  assert.equal(canAccessRole("agent", "admin"), false);
  assert.equal(canAccessRole("admin", "admin"), true);
});

test("ticket filters encode search and page values and mutations send CSRF", async () => {
  const path = ticketListPath({ page: 2, limit: 10, search: "email & subject", category: "delivery", priority: "high", status: "in_progress" });
  assert.match(path, /page=2/);
  assert.match(path, /search=email\+%26\+subject/);
  assert.match(path, /category=delivery/);
  assert.match(path, /priority=high/);
  assert.match(path, /status=in_progress/);

  const calls: Array<{ url: string; init?: RequestInit }> = [];
  mockFetch(async (input, init) => { calls.push({ url: String(input), init }); return jsonResponse({ data: { changed: true, ticket: {} } }); });
  await ticketService.correct("ticket/id", { priority: "urgent" }, "csrf-correction");
  await ticketService.setStatus("ticket-2", "resolved", "csrf-status");
  await ticketService.retriage("ticket-3", "csrf-retriage");
  assert.match(calls[0]?.url ?? "", /tickets\/ticket%2Fid\/classification/);
  assert.equal(new Headers(calls[0]?.init?.headers).get("X-CSRF-Token"), "csrf-correction");
  assert.deepEqual(JSON.parse(String(calls[1]?.init?.body)), { status: "resolved" });
  assert.equal(new Headers(calls[2]?.init?.headers).get("X-CSRF-Token"), "csrf-retriage");
});

test("queue stats and list API request real backend data with page parameters", async () => {
  const paths: string[] = [];
  mockFetch(async (input) => { paths.push(String(input)); return jsonResponse({ data: { total: 0, byStatus: {}, byPriority: {} } }); });
  await ticketService.list({ page: 3, limit: 10, search: "", category: "", priority: "", status: "" });
  await ticketService.stats();
  assert.match(paths[0] ?? "", /page=3/);
  assert.match(paths[1] ?? "", /\/tickets\/stats$/);
});

test("admin analytics changes the period request and safely renders definitions and empty trends", async () => {
  const requests: string[] = [];
  mockFetch(async (input) => {
    requests.push(String(input));
    return jsonResponse({ data: { period: String(input).includes("90d") ? "90d" : "7d" } });
  });
  await adminService.analytics("7d");
  await adminService.analytics("90d");
  assert.match(requests[0] ?? "", /period=7d/);
  assert.match(requests[1] ?? "", /period=90d/);

  const metricMarkup = renderToStaticMarkup(<MetricCard title="Correction-based accuracy" value="Not measured" definition="Reviewed AI predictions only." />);
  assert.match(metricMarkup, /Correction-based accuracy/);
  assert.match(metricMarkup, /Reviewed AI predictions only/);
  const trendMarkup = renderToStaticMarkup(<TrendChart points={[]} />);
  assert.match(trendMarkup, /No tickets in this period/);
  assert.match(trendMarkup, /Ticket creation/);
  assert.equal(formatPercentage(0, 0), "Not measured");
});

test("admin dashboard starts with explicit loading feedback instead of fabricated analytics", () => {
  const markup = renderToStaticMarkup(<AuthProvider><ToastProvider><AdminDashboard /></ToastProvider></AuthProvider>);
  assert.match(markup, /Loading analytics/);
  assert.doesNotMatch(markup, /1,284/);
});
