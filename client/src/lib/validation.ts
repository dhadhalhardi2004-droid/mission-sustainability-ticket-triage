export interface CustomerTicketInput {
  customerName: string;
  customerEmail: string;
  subject: string;
  message: string;
}

export type CustomerTicketErrors = Partial<Record<keyof CustomerTicketInput, string>>;

export function validateCustomerTicket(input: CustomerTicketInput): CustomerTicketErrors {
  const errors: CustomerTicketErrors = {};
  if (!input.customerName.trim() || input.customerName.trim().length > 120) errors.customerName = "Enter a name up to 120 characters.";
  if (!input.customerEmail.trim() || input.customerEmail.trim().length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(input.customerEmail.trim())) {
    errors.customerEmail = "Enter a valid email address.";
  }
  if (!input.subject.trim() || input.subject.trim().length > 200) errors.subject = "Enter a subject up to 200 characters.";
  if (!input.message.trim() || input.message.trim().length > 10000) errors.message = "Enter a message up to 10,000 characters.";
  return errors;
}

export function canAccessRole(userRole: string | null, requiredRole: string): boolean {
  if (!userRole) return false;
  return requiredRole === "agent" ? userRole === "agent" || userRole === "admin" : userRole === requiredRole;
}

export function formatPercentage(value: number, denominator: number): string {
  if (denominator === 0) return "Not measured";
  return `${Math.round(value * 100)}%`;
}
