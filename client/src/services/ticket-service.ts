import { apiRequest } from "@/lib/api-client";
import type {
  Classification,
  TicketCorrection,
  TicketDetails,
  TicketListResponse,
  TicketQueueStatistics,
  TicketSummary,
  TicketStatus,
} from "@/types/api";

export interface TicketListFilters {
  page: number;
  limit: number;
  search: string;
  category: string;
  priority: string;
  status: string;
}

export function ticketListPath(filters: TicketListFilters): string {
  const query = new URLSearchParams({ page: String(filters.page), limit: String(filters.limit), sort: "desc" });
  if (filters.search.trim()) query.set("search", filters.search.trim());
  if (filters.category) query.set("category", filters.category);
  if (filters.priority) query.set("priority", filters.priority);
  if (filters.status) query.set("status", filters.status);
  return `/tickets?${query.toString()}`;
}

export const ticketService = {
  submit(input: { customerName: string; customerEmail: string; subject: string; message: string }) {
    return apiRequest<{ ticketId: string }>("/tickets", { method: "POST", body: JSON.stringify(input) });
  },
  list(filters: TicketListFilters) {
    return apiRequest<TicketListResponse>(ticketListPath(filters));
  },
  stats() {
    return apiRequest<TicketQueueStatistics>("/tickets/stats");
  },
  detail(id: string) {
    return apiRequest<{ ticket: TicketDetails; corrections: TicketCorrection[] }>(`/tickets/${encodeURIComponent(id)}`);
  },
  correct(id: string, values: Partial<Classification>, csrfToken: string) {
    return apiRequest<{ ticket: TicketSummary; changed: boolean }>(`/tickets/${encodeURIComponent(id)}/classification`, {
      method: "PATCH",
      headers: { "X-CSRF-Token": csrfToken },
      body: JSON.stringify(values),
    });
  },
  setStatus(id: string, status: TicketStatus, csrfToken: string) {
    return apiRequest<{ ticket: TicketSummary }>(`/tickets/${encodeURIComponent(id)}/status`, {
      method: "PATCH",
      headers: { "X-CSRF-Token": csrfToken },
      body: JSON.stringify({ status }),
    });
  },
  retriage(id: string, csrfToken: string) {
    return apiRequest<{ ticket: TicketSummary }>(`/tickets/${encodeURIComponent(id)}/retriage`, {
      method: "POST",
      headers: { "X-CSRF-Token": csrfToken },
    });
  },
};
