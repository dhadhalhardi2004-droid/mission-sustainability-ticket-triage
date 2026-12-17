import type { TicketPriority, TicketStatus } from "@/types/api";

const priorityLabels: Record<TicketPriority, string> = { low: "Low", medium: "Medium", high: "High", urgent: "Urgent" };
const statusLabels: Record<TicketStatus, string> = { triaged: "Triaged", in_progress: "In progress", resolved: "Resolved" };

export function PriorityBadge({ value }: { value: TicketPriority }) {
  return <span className={`badge priority-${value}`}><span className="badge-dot" />{priorityLabels[value]}</span>;
}

export function StatusBadge({ value }: { value: TicketStatus }) {
  return <span className={`badge status-${value}`}>{statusLabels[value]}</span>;
}

export function SentimentBadge({ value }: { value: string }) {
  return <span className={`badge sentiment-${value}`}>{value}</span>;
}
