import { apiRequest } from "@/lib/api-client";
import type { AgentListResponse, AnalyticsPeriod, AnalyticsResponse, User } from "@/types/api";

export const adminService = {
  analytics(period: AnalyticsPeriod) {
    return apiRequest<AnalyticsResponse>(`/admin/analytics?period=${encodeURIComponent(period)}`);
  },
  agents(page = 1, limit = 20) {
    return apiRequest<AgentListResponse>(`/admin/agents?page=${page}&limit=${limit}`);
  },
  createAgent(input: { name: string; email: string; password: string }, csrfToken: string) {
    return apiRequest<{ agent: User }>("/admin/agents", {
      method: "POST",
      headers: { "X-CSRF-Token": csrfToken },
      body: JSON.stringify(input),
    });
  },
  setAgentActive(id: string, isActive: boolean, csrfToken: string) {
    return apiRequest<{ agent: User }>(`/admin/agents/${encodeURIComponent(id)}/status`, {
      method: "PATCH",
      headers: { "X-CSRF-Token": csrfToken },
      body: JSON.stringify({ isActive }),
    });
  },
};
