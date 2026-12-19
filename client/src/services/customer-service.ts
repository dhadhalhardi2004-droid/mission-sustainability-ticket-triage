import { apiRequest } from "@/lib/api-client";
import type { CustomerTicket, CustomerTicketListResponse } from "@/types/api";

export const customerService = {
  list(page = 1, limit = 10): Promise<CustomerTicketListResponse> {
    return apiRequest<CustomerTicketListResponse>(`/customer/tickets?page=${page}&limit=${limit}`);
  },
  detail(id: string): Promise<{ ticket: CustomerTicket }> {
    return apiRequest<{ ticket: CustomerTicket }>(`/customer/tickets/${encodeURIComponent(id)}`);
  },
  submit(subject: string, message: string, csrfToken: string): Promise<{ ticketId: string }> {
    return apiRequest<{ ticketId: string }>("/customer/tickets", {
      method: "POST",
      headers: { "X-CSRF-Token": csrfToken },
      body: JSON.stringify({ subject, message }),
    });
  },
};
