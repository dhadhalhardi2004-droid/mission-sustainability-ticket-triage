import nodemailer from "nodemailer";
import type SMTPTransport from "nodemailer/lib/smtp-transport";
import { env } from "../../config/env.js";
import { EmailDeliveryError, type EmailDeliveryFailureKind } from "./email-delivery.error.js";
import type { EmailSender } from "./email-sender.interface.js";

interface OtpMail {
  from: string;
  to: string;
  subject: string;
  text: string;
}

interface SmtpTransport {
  sendMail(message: OtpMail): Promise<unknown>;
  close(): void;
}

type SmtpTransportFactory = (options: SMTPTransport.Options) => SmtpTransport;

const createSmtpTransport: SmtpTransportFactory = (options) => {
  const transporter = nodemailer.createTransport(options);
  return {
    sendMail: (message) => transporter.sendMail(message),
    close: () => transporter.close(),
  };
};

export function classifyEmailDeliveryFailure(error: unknown): EmailDeliveryFailureKind {
  const code = getErrorProperty(error, "code")?.toUpperCase();
  const responseCode = getErrorProperty(error, "responseCode");

  if (code === "EAUTH" || responseCode === "535") return "authentication";
  if (["ETIMEDOUT", "ESOCKETTIMEDOUT", "CONNECTION_TIMEOUT"].includes(code ?? "")) return "timeout";
  if (["ECONNECTION", "ECONNREFUSED", "ECONNRESET", "ENOTFOUND", "EAI_AGAIN"].includes(code ?? "")) return "connection";
  return "provider";
}

export class SmtpEmailSender implements EmailSender {
  constructor(private readonly transportFactory: SmtpTransportFactory = createSmtpTransport) {}

  async sendOtp(to: string, code: string, expiresInMinutes: number): Promise<void> {
    if (!env.SMTP_HOST || !env.SMTP_FROM) throw new EmailDeliveryError("provider");

    let transporter: SmtpTransport | undefined;
    try {
      transporter = this.transportFactory({
        host: env.SMTP_HOST,
        port: env.SMTP_PORT,
        // Gmail's implicit TLS endpoint must never be used without TLS, even if
        // SMTP_SECURE was accidentally left false in a local environment.
        secure: env.SMTP_PORT === 465 || env.SMTP_SECURE,
        ...(env.SMTP_USER && env.SMTP_PASSWORD ? { auth: { user: env.SMTP_USER, pass: env.SMTP_PASSWORD } } : {}),
        connectionTimeout: 8000,
        greetingTimeout: 8000,
        socketTimeout: 10000,
      });
      await transporter.sendMail({
        from: env.SMTP_FROM,
        to,
        subject: "Your Mission Sustainability sign-in code",
        text: `Your sign-in code is ${code}. It expires in ${expiresInMinutes} minutes. If you did not request this code, ignore this email.`,
      });
    } catch (error) {
      throw new EmailDeliveryError(classifyEmailDeliveryFailure(error));
    } finally {
      transporter?.close();
    }
  }
}

function getErrorProperty(error: unknown, key: string): string | undefined {
  if (typeof error !== "object" || error === null || !(key in error)) return undefined;
  const value = (error as Record<string, unknown>)[key];
  return typeof value === "string" || typeof value === "number" ? String(value) : undefined;
}
