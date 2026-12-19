"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { ticketService } from "@/services/ticket-service";
import type { TicketCategory, TicketListResponse, TicketPriority, TicketQueueStatistics, TicketStatus } from "@/types/api";
import { PageTitle } from "@/components/ui/page-title";
import { PriorityBadge, StatusBadge } from "@/components/ui/status-badge";
import { Button } from "@/components/ui/button";
import { EmptyState, InlineAlert, LoadingBlock } from "@/components/ui/feedback";

const categoryOptions: TicketCategory[] = ["billing", "refund", "delivery", "account", "technical", "product_question", "other"];
const priorityOptions: TicketPriority[] = ["urgent", "high", "medium", "low"];
const statusOptions: TicketStatus[] = ["triaged", "in_progress", "resolved"];

function formatDate(value: string) {
  return new Intl.DateTimeFormat(undefined, { month: "short", day: "numeric", year: "numeric" }).format(new Date(value));
}

export function TicketQueue() {
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [category, setCategory] = useState("");
  const [priority, setPriority] = useState("");
  const [status, setStatus] = useState("");
  const [tickets, setTickets] = useState<TicketListResponse | null>(null);
  const [stats, setStats] = useState<TicketQueueStatistics | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const timeout = window.setTimeout(() => { setPage(1); setDebouncedSearch(search.trim()); }, 250);
    return () => window.clearTimeout(timeout);
  }, [search]);

  const load = useCallback(async () => {
    setError(null);
    setIsRefreshing(true);
    try {
      const [result, queueStats] = await Promise.all([
        ticketService.list({ page, limit: 10, search: debouncedSearch, category, priority, status }),
        ticketService.stats(),
      ]);
      setTickets(result);
      setStats(queueStats);
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "Could not load the ticket queue.");
    } finally {
      setIsLoading(false);
      setIsRefreshing(false);
    }
  }, [page, debouncedSearch, category, priority, status]);

  useEffect(() => { void load(); }, [load]);

  function resetFilters() {
    setSearch(""); setDebouncedSearch(""); setCategory(""); setPriority(""); setStatus(""); setPage(1);
  }

  return (
    <>
      <PageTitle eyebrow="SUPPORT WORKSPACE" title="Ticket queue" description="Triage, review, and resolve customer requests in one place."
        action={<span className="live-indicator"><i /> Live queue</span>} />

      <section className="stats-grid" aria-label="Ticket queue statistics">
        <div className="stat-card stat-card-featured"><span className="stat-icon">▦</span><span className="stat-label">All tickets</span><strong>{stats?.total.toLocaleString() ?? "—"}</strong><small>Across the full support queue</small></div>
        <div className="stat-card"><span className="stat-icon stat-icon-amber">◷</span><span className="stat-label">Needs attention</span><strong>{stats ? (stats.byStatus.triaged + stats.byStatus.in_progress).toLocaleString() : "—"}</strong><small>Triaged or being worked</small></div>
        <div className="stat-card"><span className="stat-icon stat-icon-rose">↑</span><span className="stat-label">High priority</span><strong>{stats ? (stats.byPriority.urgent + stats.byPriority.high).toLocaleString() : "—"}</strong><small>Urgent and high priority</small></div>
        <div className="stat-card"><span className="stat-icon stat-icon-green">✓</span><span className="stat-label">Resolved</span><strong>{stats?.byStatus.resolved.toLocaleString() ?? "—"}</strong><small>Marked resolved</small></div>
      </section>

      <section className="panel queue-panel">
        <div className="panel-heading queue-heading">
          <div><h2>All support tickets</h2><p>Search and filter the current workload.</p></div>
          <span className="result-count">{tickets ? `${tickets.pagination.total.toLocaleString()} results` : "Loading"}</span>
        </div>
        <div className="filter-bar">
          <label className="search-field"><span aria-hidden="true">⌕</span><input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search tickets or customers" aria-label="Search tickets or customers" /></label>
          <label className="filter-select"><span className="sr-only">Filter by category</span><select value={category} onChange={(event) => { setCategory(event.target.value); setPage(1); }}><option value="">All categories</option>{categoryOptions.map((value) => <option key={value} value={value}>{value.replaceAll("_", " ")}</option>)}</select></label>
          <label className="filter-select"><span className="sr-only">Filter by priority</span><select value={priority} onChange={(event) => { setPriority(event.target.value); setPage(1); }}><option value="">All priorities</option>{priorityOptions.map((value) => <option key={value} value={value}>{value}</option>)}</select></label>
          <label className="filter-select"><span className="sr-only">Filter by status</span><select value={status} onChange={(event) => { setStatus(event.target.value); setPage(1); }}><option value="">All statuses</option>{statusOptions.map((value) => <option key={value} value={value}>{value.replaceAll("_", " ")}</option>)}</select></label>
          {(search || category || priority || status) && <Button variant="quiet" onClick={resetFilters}>Clear</Button>}
        </div>
        {error && <div className="queue-alert"><InlineAlert>{error}</InlineAlert><Button variant="secondary" onClick={() => void load()}>Try again</Button></div>}
        {isLoading ? <LoadingBlock label="Loading tickets" /> : !error && tickets?.tickets.length === 0 ? (
          <EmptyState title="No tickets found" description="Try changing your filters, or clear them to see the full queue." action={<Button variant="secondary" onClick={resetFilters}>Clear filters</Button>} />
        ) : !error && tickets && (
          <>
            <div className="table-wrap" aria-busy={isRefreshing}>
              <table className="ticket-table">
                <thead><tr><th>Ticket</th><th>Customer</th><th>Category</th><th>Priority</th><th>Sentiment</th><th>Status</th><th>Created</th><th><span className="sr-only">Open</span></th></tr></thead>
                <tbody>{tickets.tickets.map((ticket) => <tr key={ticket.id}>
                  <td><Link className="ticket-id-link" href={`/dashboard/tickets/${ticket.id}`}>{ticket.ticketId}</Link><span className="table-secondary">{ticket.subject}</span>{ticket.currentClassification && <span className="table-secondary triage-summary">Summary: {ticket.currentClassification.summary}</span>}<span className={`triage-source ${ticket.triageProvider === "rule_based" ? "triage-source-fallback" : ""}`}>{ticket.triageProvider === "rule_based" ? "Rule-based fallback" : ticket.triageProvider === "none" ? "Not triaged" : ticket.triageProvider === "gemini" ? "Gemini AI" : "OpenAI"}</span></td>
                  <td><strong className="customer-cell">{ticket.customerName}</strong><span className="table-secondary">{ticket.customerEmail}</span></td>
                  <td><span className="category-label">{ticket.currentClassification?.category.replaceAll("_", " ") ?? "Unclassified"}</span></td>
                  <td>{ticket.currentClassification && <PriorityBadge value={ticket.currentClassification.priority} />}</td>
                  <td className="capitalize">{ticket.currentClassification?.sentiment ?? "—"}</td>
                  <td><StatusBadge value={ticket.status} /></td>
                  <td className="date-cell">{formatDate(ticket.createdAt)}</td>
                  <td><Link className="row-open" href={`/dashboard/tickets/${ticket.id}`} aria-label={`Open ticket ${ticket.ticketId}`}>→</Link></td>
                </tr>)}</tbody>
              </table>
            </div>
            <div className="pagination-bar">
              <p>Showing <strong>{tickets.pagination.total === 0 ? 0 : (page - 1) * tickets.pagination.limit + 1}–{Math.min(page * tickets.pagination.limit, tickets.pagination.total)}</strong> of <strong>{tickets.pagination.total}</strong> tickets</p>
              <div className="pagination-actions"><Button variant="secondary" disabled={page <= 1 || isRefreshing} onClick={() => setPage((current) => Math.max(1, current - 1))}>← Previous</Button><span>Page {page} of {Math.max(1, tickets.pagination.totalPages)}</span><Button variant="secondary" disabled={page >= tickets.pagination.totalPages || isRefreshing} onClick={() => setPage((current) => current + 1)}>Next →</Button></div>
            </div>
          </>
        )}
      </section>
    </>
  );
}
