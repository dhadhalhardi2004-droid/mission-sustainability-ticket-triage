export type EmailDeliveryFailureKind = "authentication" | "timeout" | "connection" | "provider";

export class EmailDeliveryError extends Error {
  constructor(public readonly kind: EmailDeliveryFailureKind) {
    super("Email delivery failed");
    this.name = "EmailDeliveryError";
  }
}
