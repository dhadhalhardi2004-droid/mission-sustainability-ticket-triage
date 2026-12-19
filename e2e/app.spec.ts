import { expect, test, type Page } from "@playwright/test";

const apiUrl = process.env.E2E_API_URL!;
const mailControlUrl = process.env.E2E_SMTP_CONTROL_URL!;
const adminEmail = process.env.E2E_ADMIN_EMAIL!;
const adminPassword = process.env.E2E_ADMIN_PASSWORD!;

async function readOtp(email: string): Promise<string> {
  const deadline = Date.now() + 5000;
  while (Date.now() < deadline) {
    const response = await fetch(`${mailControlUrl}/otp?email=${encodeURIComponent(email)}`);
    if (response.ok) return (await response.json() as { code: string }).code;
    await new Promise((resolveWait) => setTimeout(resolveWait, 100));
  }
  throw new Error("Test email sink did not receive a verification code.");
}

async function signInWithOtp(page: Page, email: string, name: string): Promise<void> {
  await page.goto("/login");
  await page.getByRole("textbox", { name: "Your name" }).fill(name);
  await page.getByRole("textbox", { name: "Email address" }).fill(email);
  await page.getByRole("button", { name: "Email me a sign-in code" }).click();
  await expect(page.getByRole("status")).toContainText("a code has been sent");
  const code = await readOtp(email);
  await page.getByRole("textbox", { name: "Email verification code" }).fill(code);
  await page.getByRole("button", { name: "Verify code and continue" }).click();
}

async function signInAsAdmin(page: Page): Promise<void> {
  await page.goto("/login");
  await page.getByRole("tab", { name: "Admin password" }).click();
  await page.getByRole("textbox", { name: "Account email" }).fill(adminEmail);
  await page.getByLabel("Password").fill(adminPassword);
  await page.getByRole("button", { name: "Sign in with password" }).click();
  await page.waitForURL("**/admin");
}

test.describe.serial("real customer, agent, and admin browser journeys", () => {
  test("guest ticket submission, validation, customer signup, ownership, and mobile layout", async ({ page, browser }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto("/");
    await expect(page.getByRole("heading", { name: /Good support/ })).toBeVisible();
    await page.getByRole("button", { name: /Send support request/ }).click();
    await expect(page.getByText("Enter a name up to 120 characters.")).toBeVisible();
    await page.getByRole("textbox", { name: "Your name" }).fill("E2E Guest");
    await page.getByRole("textbox", { name: "Email address" }).fill("not-an-email");
    await page.getByRole("textbox", { name: "Subject" }).fill("Synthetic browser ticket");
    await page.getByRole("textbox", { name: "How can we help?" }).fill("This message is synthetic browser test data.");
    await page.getByRole("button", { name: /Send support request/ }).click();
    await expect(page.getByText("Enter a valid email address.")).toBeVisible();

    await page.getByRole("textbox", { name: "Email address" }).fill("guest@e2e.invalid");
    await page.getByRole("button", { name: /Send support request/ }).click();
    await expect(page.getByRole("heading", { name: "We have your request." })).toBeVisible();
    const guestTicketId = await page.locator(".ticket-id-display strong").innerText();
    expect(guestTicketId).toMatch(/^MS-/);

    await signInWithOtp(page, "customer-one@e2e.invalid", "Customer One");
    await page.waitForURL("**/customer");
    await page.getByRole("button", { name: "Toggle navigation" }).click();
    await expect(page.getByRole("button", { name: "Toggle navigation" })).toHaveAttribute("aria-expanded", "true");
    await page.getByRole("button", { name: "Toggle navigation" }).click();
    await expect(page.getByRole("heading", { name: "No tickets yet" })).toBeVisible();
    await page.getByLabel("Subject").fill("Customer account ticket");
    await page.getByLabel("How can we help?").fill("Synthetic account-owned request for the browser journey.");
    await page.getByRole("button", { name: "Submit support request" }).click();
    await expect(page.getByRole("button", { name: /MS-.*Customer account ticket/ })).toBeVisible();
    const ownTicketId = await page.getByRole("button", { name: /Customer account ticket/ }).locator("strong").innerText();
    await page.getByRole("button", { name: /Customer account ticket/ }).click();
    await expect(page.getByRole("dialog")).toContainText("Customer account ticket");
    await page.getByRole("button", { name: "Close ticket details" }).click();
    await expect(page.getByRole("dialog")).toHaveCount(0);

    const anotherCustomer = await browser.newPage();
    await signInWithOtp(anotherCustomer, "customer-two@e2e.invalid", "Customer Two");
    await anotherCustomer.waitForURL("**/customer");
    await expect(anotherCustomer.getByRole("heading", { name: "No tickets yet" })).toBeVisible();
    const ownResponse = await page.request.get(`${apiUrl}/customer/tickets?limit=20`);
    const ownData = await ownResponse.json() as { data: { tickets: Array<{ id: string; ticketId: string }> } };
    const ownedTicket = ownData.data.tickets.find((ticket) => ticket.ticketId === ownTicketId);
    expect(ownedTicket).toBeTruthy();
    const crossAccount = await anotherCustomer.request.get(`${apiUrl}/customer/tickets/${ownedTicket!.id}`);
    expect(crossAccount.status()).toBe(404);
    const forbiddenStaffQueue = await anotherCustomer.request.get(`${apiUrl}/tickets`);
    expect(forbiddenStaffQueue.status()).toBe(403);
    const unauthorizedAdmin = await anotherCustomer.request.get(`${apiUrl}/admin/analytics`);
    expect(unauthorizedAdmin.status()).toBe(403);

    const unauthenticated = await browser.newPage();
    await unauthenticated.goto("/agent");
    await expect(unauthenticated).toHaveURL(/\/login\?next=%2Fagent/);
    const withoutSession = await unauthenticated.request.get(`${apiUrl}/tickets`);
    expect(withoutSession.status()).toBe(401);

    const overflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth);
    expect(overflow).toBe(false);
    await expect(page.locator(".toast-region .toast")).toHaveCount(0, { timeout: 6000 });
    await anotherCustomer.close();
    await unauthenticated.close();
    await page.screenshot({ path: "test-results/e2e/customer-mobile.png", fullPage: true });
  });

  test("admin analytics, role restrictions, agent creation and access activation", async ({ page, browser }) => {
    await page.goto("/login");
    await page.getByRole("tab", { name: "Admin password" }).click();
    await page.getByRole("textbox", { name: "Account email" }).fill(adminEmail);
    await page.getByLabel("Password").fill("intentionally-incorrect-password");
    await page.getByRole("button", { name: "Sign in with password" }).click();
    await expect(page.getByText("Invalid email or password")).toBeVisible();
    await signInAsAdmin(page);
    await expect(page.getByRole("heading", { name: "System analytics" })).toBeVisible();
    await expect(page.locator(".metric-card-top > span").getByText("Total tickets", { exact: true })).toBeVisible();
    await expect(page.getByLabel("Analytics period")).toHaveValue("30d");
    for (const period of ["7d", "90d", "all"]) {
      await page.getByLabel("Analytics period").selectOption(period);
      await expect(page.locator(".metric-card-top > span").getByText("Total tickets", { exact: true })).toBeVisible();
    }

    await page.getByLabel("Full name").fill("E2E Support Agent");
    await page.getByLabel("Work email").fill("agent@e2e.invalid");
    await page.getByRole("button", { name: "Add agent" }).click();
    await expect(page.getByText("Support agent created.")).toBeVisible();
    const agentRow = page.locator(".agent-row", { hasText: "agent@e2e.invalid" });
    await expect(agentRow.getByText("Active")).toBeVisible();
    const otherPage = await browser.newPage();
    await signInWithOtp(otherPage, "customer-three@e2e.invalid", "Customer Three");
    await otherPage.waitForURL("**/customer");
    const deniedCreate = await otherPage.request.post(`${apiUrl}/admin/agents`, {
      data: { name: "Should Not Exist", email: "forbidden@e2e.invalid" },
    });
    expect(deniedCreate.status()).toBe(403);
    await otherPage.close();

    await page.goto("/admin");
    await expect(page.getByText("E2E Support Agent")).toBeVisible();
    await page.setViewportSize({ width: 1440, height: 1000 });
    await page.screenshot({ path: "test-results/e2e/admin-desktop.png", fullPage: true });
  });

  test("agent queue filtering, pagination, status audit, corrections, retries, and CSRF", async ({ page }) => {
    await signInWithOtp(page, "agent@e2e.invalid", "E2E Support Agent");
    await page.waitForURL("**/agent");
    await expect(page.getByRole("heading", { name: "Ticket queue" })).toBeVisible();
    await page.getByLabel("Search tickets or customers").fill("MS-E2E-PRIMARY-QUEUE");
    await expect(page.getByRole("link", { name: "MS-E2E-PRIMARY-QUEUE", exact: true })).toBeVisible();
    await page.getByLabel("Filter by category").selectOption("product_question");
    await page.getByLabel("Filter by priority").selectOption("medium");
    await page.getByLabel("Filter by status").selectOption("triaged");
    await expect(page.getByText("1 results")).toBeVisible();
    await page.getByRole("button", { name: "Clear" }).click();
    await expect(page.getByRole("button", { name: "Next →", exact: true })).toBeEnabled();
    await page.getByRole("button", { name: "Next →", exact: true }).click();
    await expect(page.getByText("Page 2 of 2")).toBeVisible();
    await page.getByLabel("Search tickets or customers").fill("MS-E2E-PRIMARY-QUEUE");
    await page.getByRole("link", { name: "MS-E2E-PRIMARY-QUEUE", exact: true }).click();
    await expect(page.getByRole("heading", { name: "Primary queue ticket" })).toBeVisible();
    await expect(page.getByText("Original AI prediction")).toBeVisible();

    const ticketObjectId = new URL(page.url()).pathname.split("/").at(-1);
    const csrf = await page.evaluate(() => document.cookie.split("; ").find((value) => value.startsWith("csrf_token="))?.split("=")[1]);
    expect(ticketObjectId).toMatch(/^[a-f\d]{24}$/i);
    expect(csrf).toBeTruthy();
    const forgedStatus = await page.request.patch(`${apiUrl}/tickets/${ticketObjectId}/status`, {
      headers: { Origin: new URL(page.url()).origin, "X-CSRF-Token": decodeURIComponent(csrf!) },
      data: { status: "in_progress", actorName: "Forged actor", actorEmail: "forged@invalid.test" },
    });
    expect(forgedStatus.status()).toBe(400);

    await page.locator(".status-panel select").selectOption("in_progress");
    const history = page.locator("section", { has: page.getByRole("heading", { name: "Status history" }) });
    await expect(history).toContainText("E2E Support Agent");
    await expect(history).toContainText("triaged");
    await expect(history).toContainText("in progress");
    await page.locator(".correction-form select").first().selectOption("billing");
    await page.locator(".correction-form textarea").fill("Corrected by the authenticated E2E support agent.");
    await page.getByRole("button", { name: "Save classification" }).click();
    await expect(page.getByText("Classification saved.")).toBeVisible();
    await expect(page.locator(".classification-card-muted")).toContainText(/product question/i);
    const corrections = page.locator("section", { has: page.getByRole("heading", { name: "Correction history" }) });
    await expect(corrections).toContainText("E2E Support Agent");
    await expect(corrections).toContainText("billing");

    await expect(page.locator(".toast-region .toast")).toHaveCount(0, { timeout: 6000 });
    const failedList = await page.request.get(`${apiUrl}/tickets?search=MS-E2E-FAILED-TRIAGE`);
    expect(failedList.ok()).toBeTruthy();
    const failedData = await failedList.json() as { data: { tickets: Array<{ id: string }> } };
    const failedId = failedData.data.tickets[0]?.id;
    expect(failedId).toBeTruthy();
    const noCsrf = await page.request.post(`${apiUrl}/tickets/${failedId}/retriage`, {
      headers: { Origin: new URL(page.url()).origin },
    });
    expect(noCsrf.status()).toBe(403);
    const retry = await page.request.post(`${apiUrl}/tickets/${failedId}/retriage`, {
      headers: { Origin: new URL(page.url()).origin, "X-CSRF-Token": decodeURIComponent(csrf!) },
    });
    expect(retry.ok()).toBeTruthy();
    const retried = await retry.json() as { data: { ticket: { triageProvider: string; triageStatus: string; triageHistory: unknown[] } } };
    expect(retried.data.ticket.triageProvider).toBe("rule_based");
    expect(retried.data.ticket.triageStatus).toBe("fallback");
    expect(retried.data.ticket.triageHistory).toHaveLength(1);

    await page.screenshot({ path: "test-results/e2e/agent-ticket-desktop.png", fullPage: true });
    await page.setViewportSize({ width: 390, height: 844 });
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth);
    expect(overflow).toBe(false);
    await page.screenshot({ path: "test-results/e2e/agent-ticket-mobile.png", fullPage: true });

    await page.goto("/admin");
    await expect(page).toHaveURL(/\/agent$/);
    const adminApi = await page.request.get(`${apiUrl}/admin/analytics`);
    expect(adminApi.status()).toBe(403);
  });

  test("admin can deactivate and reactivate an agent", async ({ page }) => {
    await signInAsAdmin(page);
    const agentRow = page.locator(".agent-row", { hasText: "agent@e2e.invalid" });
    page.once("dialog", (dialog) => dialog.accept());
    await page.getByRole("button", { name: "Deactivate" }).click();
    await expect(agentRow.getByText("Inactive")).toBeVisible();
    await expect(agentRow.getByRole("button", { name: "Activate" })).toBeVisible();
    await agentRow.getByRole("button", { name: "Activate" }).click();
    await expect(agentRow.getByText("Active")).toBeVisible();

  });
});
