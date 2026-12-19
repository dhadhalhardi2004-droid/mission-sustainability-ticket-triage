"use client";

import Link from "next/link";
import { FormEvent, useCallback, useEffect, useState } from "react";
import { customerService } from "@/services/customer-service";
import { useAuth } from "@/features/auth/auth-context";
import { useToast } from "@/components/layout/toast-provider";
import { Button } from "@/components/ui/button";
import { EmptyState, InlineAlert, LoadingBlock } from "@/components/ui/feedback";
import { PageTitle } from "@/components/ui/page-title";
import { StatusBadge } from "@/components/ui/status-badge";
import type { CustomerTicket, CustomerTicketListResponse } from "@/types/api";

function date(value: string) {
  return new Intl.DateTimeFormat(undefined, { dateStyle: "medium" }).format(new Date(value));
}

export default function CustomerPage() {
  const { csrfToken, user } = useAuth();
  const { notify } = useToast();
  const [result, setResult] = useState<CustomerTicketListResponse | null>(null);
  const [selected, setSelected] = useState<CustomerTicket | null>(null);
  const [subject, setSubject] = useState("");
  const [message, setMessage] = useState("");
  const [page, setPage] = useState(1);
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setError(null);
    try { setResult(await customerService.list(page)); }
    catch (cause) { setError(cause instanceof Error ? cause.message : "Could not load your tickets."); }
    finally { setLoading(false); }
  }, [page]);
  useEffect(() => { void load(); }, [load]);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy || !csrfToken) return;
    setBusy(true);
    setError(null);
    try {
      const submitted = await customerService.submit(subject.trim(), message.trim(), csrfToken);
      setSubject(""); setMessage(""); setPage(1);
      await customerService.list(1).then(setResult);
      notify(`Ticket ${submitted.ticketId} was submitted successfully.`);
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Ticket submission failed."); }
    finally { setBusy(false); }
  }

  async function openTicket(ticket: CustomerTicket) {
    try { setSelected((await customerService.detail(ticket.id)).ticket); }
    catch (cause) { notify(cause instanceof Error ? cause.message : "Could not open ticket details.", "error"); }
  }

  return <>
    <PageTitle eyebrow="CUSTOMER PORTAL" title={`Hello, ${user?.name.split(" ")[0] ?? "there"}`} description="Submit a support request and follow the status of your tickets." />
    {error && <InlineAlert>{error}</InlineAlert>}
    <div className="customer-dashboard-grid">
      <section className="panel detail-panel">
        <div className="panel-heading"><div><h2>Submit a ticket</h2><p>Our support team will review your request.</p></div></div>
        <form className="form-stack" onSubmit={(event) => void submit(event)}>
          <label className="field"><span>Subject</span><input required maxLength={200} value={subject} onChange={(event) => setSubject(event.target.value)} /></label>
          <label className="field"><span>How can we help?</span><textarea required minLength={10} maxLength={10000} rows={6} value={message} onChange={(event) => setMessage(event.target.value)} /></label>
          <div><Button type="submit" disabled={busy}>{busy ? "Submitting…" : "Submit support request"}</Button></div>
          <p className="form-note">Submitting as {user?.email}</p>
        </form>
      </section>
      <section className="panel detail-panel customer-ticket-panel">
        <div className="panel-heading"><div><h2>Your tickets</h2><p>Only you can see tickets submitted from this account.</p></div></div>
        {loading ? <LoadingBlock label="Loading your tickets" /> : !result?.tickets.length ? <EmptyState title="No tickets yet" description="Your support requests will appear here after you submit them." /> : <>
          <div className="customer-ticket-list">{result.tickets.map((ticket) => <article className="customer-ticket-row" key={ticket.id}>
            <button type="button" className="customer-ticket-open" onClick={() => void openTicket(ticket)}><strong>{ticket.ticketId}</strong><span>{ticket.subject}</span><small>Submitted {date(ticket.createdAt)}</small></button>
            <StatusBadge value={ticket.status} />
          </article>)}</div>
          <div className="pagination-row"><span>Page {result.pagination.page} of {Math.max(1, result.pagination.totalPages)} · {result.pagination.total} tickets</span><div><Button variant="secondary" disabled={page <= 1} onClick={() => setPage((value) => Math.max(1, value - 1))}>Previous</Button> <Button variant="secondary" disabled={page >= result.pagination.totalPages} onClick={() => setPage((value) => value + 1)}>Next</Button></div></div>
        </>}
      </section>
    </div>
    {selected && <div className="dialog-backdrop" role="presentation" onClick={() => setSelected(null)}><section className="panel customer-ticket-dialog" role="dialog" aria-modal="true" aria-labelledby="customer-ticket-title" onClick={(event) => event.stopPropagation()}>
      <button type="button" className="dialog-close" aria-label="Close ticket details" onClick={() => setSelected(null)}>×</button><p className="eyebrow">{selected.ticketId}</p><h2 id="customer-ticket-title">{selected.subject}</h2><StatusBadge value={selected.status} />
      <h3>Your message</h3><p className="message-content">{selected.message}</p>
      {selected.currentClassification && <><h3>Support summary</h3><p>{selected.currentClassification.summary}</p><p>{selected.currentClassification.category.replaceAll("_", " ")} · {selected.currentClassification.priority}</p></>}
      <Link className="text-link" href="/">Need help with another issue?</Link>
    </section></div>}
  </>;
}
