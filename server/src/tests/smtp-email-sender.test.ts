import assert from "node:assert/strict";
import { test } from "node:test";
import type SMTPTransport from "nodemailer/lib/smtp-transport";
import { EmailDeliveryError } from "../integrations/email/email-delivery.error.js";

process.env.SMTP_HOST = "smtp.gmail.com";
process.env.SMTP_PORT = "465";
process.env.SMTP_SECURE = "false";
process.env.SMTP_USER = "otp-test@example.com";
process.env.SMTP_PASSWORD = "test-only-password";
process.env.SMTP_FROM = "otp-test@example.com";

const { SmtpEmailSender } = await import("../integrations/email/smtp-email-sender.js");

test("SMTP sender uses Gmail implicit TLS, bounded timeouts and closes after delivery", async () => {
  let options: SMTPTransport.Options | undefined;
  let sentMessage: { to?: string; text?: string } | undefined;
  let closed = false;
  const sender = new SmtpEmailSender((transportOptions) => {
    options = transportOptions;
    return {
      async sendMail(message) { sentMessage = message; },
      close() { closed = true; },
    };
  });

  await sender.sendOtp("customer@example.com", "123456", 10);

  assert.equal(options?.host, "smtp.gmail.com");
  assert.equal(options?.port, 465);
  assert.equal(options?.secure, true);
  assert.equal(options?.connectionTimeout, 8000);
  assert.equal(options?.greetingTimeout, 8000);
  assert.equal(options?.socketTimeout, 10000);
  assert.ok(options?.auth);
  assert.equal(sentMessage?.to, "customer@example.com");
  assert.match(sentMessage?.text ?? "", /123456/);
  assert.equal(closed, true);
});

test("SMTP authentication, timeout and connection errors are classified without exposing provider details", async () => {
  const failures: Array<{ error: Error; kind: EmailDeliveryError["kind"] }> = [
    { error: Object.assign(new Error("private SMTP response"), { code: "EAUTH", responseCode: 535 }), kind: "authentication" },
    { error: Object.assign(new Error("private timeout details"), { code: "ETIMEDOUT" }), kind: "timeout" },
    { error: Object.assign(new Error("private connection details"), { code: "ECONNECTION" }), kind: "connection" },
  ];

  for (const failure of failures) {
    const sender = new SmtpEmailSender(() => ({
      async sendMail() { throw failure.error; },
      close() {},
    }));
    await assert.rejects(sender.sendOtp("customer@example.com", "123456", 10), (error: unknown) => {
      assert.ok(error instanceof EmailDeliveryError);
      assert.equal(error.kind, failure.kind);
      assert.equal(error.message, "Email delivery failed");
      assert.equal(error.message.includes(failure.error.message), false);
      return true;
    });
  }
});

test("SMTP provider failures do not leak server response text", async () => {
  const sender = new SmtpEmailSender(() => ({
    async sendMail() { throw new Error("provider-private-response"); },
    close() {},
  }));

  await assert.rejects(sender.sendOtp("customer@example.com", "123456", 10), (error: unknown) => {
    assert.ok(error instanceof EmailDeliveryError);
    assert.equal(error.kind, "provider");
    assert.equal(error.message.includes("provider-private-response"), false);
    return true;
  });
});
