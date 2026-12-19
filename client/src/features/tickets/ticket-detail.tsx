"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { ticketService } from "@/services/ticket-service";
import { useAuth } from "@/features/auth/auth-context";
import { useToast } from "@/components/layout/toast-provider";
import type { Classification, TicketCategory, TicketDetails, TicketPriority, TicketSentiment, TicketStatus, TicketCorrection, TicketNote, TicketStatusHistoryEntry } from "@/types/api";
import { PageTitle } from "@/components/ui/page-title";
import { Button } from "@/components/ui/button";
import { EmptyState, InlineAlert, LoadingBlock } from "@/components/ui/feedback";
import { PriorityBadge, SentimentBadge, StatusBadge } from "@/components/ui/status-badge";
import { StatusHistory } from "@/components/tickets/status-history";

const categories: TicketCategory[] = ["billing", "refund", "delivery", "account", "technical", "product_question", "other"];
const priorities: TicketPriority[] = ["low", "medium", "high", "urgent"];
const sentiments: TicketSentiment[] = ["positive", "neutral", "negative", "angry"];
const statuses: TicketStatus[] = ["triaged", "in_progress", "resolved"];

function formatDateTime(value: string) {
  return new Intl.DateTimeFormat(undefined, { dateStyle: "medium", timeStyle: "short" }).format(new Date(value));
}

function ClassificationCard({ title, value, tone }: { title: string; value: Classification | null; tone?: "muted" }) {
  return (
    <div className={`classification-card ${tone === "muted" ? "classification-card-muted" : ""}`}>
      <span className="classification-card-title">{title}</span>
      {value ? <><strong>{value.category.replaceAll("_", " ")}</strong><span className="classification-values"><PriorityBadge value={value.priority} /><SentimentBadge value={value.sentiment} /></span><p>{value.summary}</p></> : <span className="muted-text">Not available</span>}
    </div>
  );
}

function CorrectionTimeline({ corrections }: { corrections: TicketCorrection[] }) {
  if (corrections.length === 0) return <EmptyState title="No corrections yet" description="Classification edits from the support team will appear here." />;
  return <ol className="timeline">{corrections.map((correction) => <li className="timeline-item" key={correction.id}>
    <span className="timeline-marker timeline-marker-correction" aria-hidden="true">↗</span>
    <div className="timeline-body"><div className="timeline-heading"><strong>{correction.correctedBy.name ?? "Support team member"}</strong><time dateTime={correction.createdAt}>{formatDateTime(correction.createdAt)}</time></div>
      <p>Classification updated</p><div className="change-comparison"><span><small>Before</small><b>{correction.previousValues.category} · {correction.previousValues.priority} · {correction.previousValues.sentiment}</b><small className="summary-change">{correction.previousValues.summary}</small></span><span aria-hidden="true">→</span><span><small>After</small><b>{correction.correctedValues.category} · {correction.correctedValues.priority} · {correction.correctedValues.sentiment}</b><small className="summary-change">{correction.correctedValues.summary}</small></span></div>
    </div>
  </li>)}</ol>;
}

export function TicketDetail() {
  const params = useParams<{ id: string }>();
  const id = params.id;
  const { csrfToken } = useAuth();
  const { notify } = useToast();
  const [ticket, setTicket] = useState<TicketDetails | null>(null);
  const [corrections, setCorrections] = useState<TicketCorrection[]>([]);
  const [notes, setNotes] = useState<TicketNote[]>([]);
  const [statusHistory, setStatusHistory] = useState<TicketStatusHistoryEntry[]>([]);
  const [noteDraft, setNoteDraft] = useState("");
  const [draft, setDraft] = useState<Classification | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const mutationLock = useRef(false);

  const load = useCallback(async () => {
    setError(null);
    try {
      const result = await ticketService.detail(id);
      setTicket(result.ticket);
      setCorrections(result.corrections);
      setNotes(result.notes);
      setStatusHistory(result.statusHistory);
      setDraft(result.ticket.currentClassification);
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "Could not load this ticket.");
    } finally {
      setIsLoading(false);
    }
  }, [id]);
  useEffect(() => { void load(); }, [load]);

  async function runMutation(task: () => Promise<unknown>, success: string) {
    if (mutationLock.current) return;
    mutationLock.current = true;
    setIsSaving(true);
    try {
      await task();
      await load();
      notify(success);
    } catch (failure) {
      notify(failure instanceof Error ? failure.message : "The update could not be saved.", "error");
    } finally {
      mutationLock.current = false;
      setIsSaving(false);
    }
  }

  if (isLoading) return <LoadingBlock label="Loading ticket" />;
  if (error && !ticket) return <><Link className="back-link" href="/dashboard">← Back to ticket queue</Link><InlineAlert>{error}</InlineAlert><Button variant="secondary" onClick={() => { setIsLoading(true); void load(); }}>Try again</Button></>;
  if (!ticket || !draft) return <EmptyState title="Ticket unavailable" description={error ?? "This ticket could not be found."} action={<Link href="/dashboard" className="text-link">Return to the queue</Link>} />;

  return (
    <>
      <Link className="back-link" href="/dashboard">← Back to ticket queue</Link>
      <PageTitle eyebrow={ticket.ticketId} title={ticket.subject} description={`Submitted ${formatDateTime(ticket.createdAt)} by ${ticket.customerName}`} action={<StatusBadge value={ticket.status} />} />
      {error && <InlineAlert>{error}</InlineAlert>}
      <div className="detail-layout">
        <div className="detail-main-column">
          <section className="panel detail-panel">
            <div className="panel-heading"><div><h2>Customer message</h2><p>Original request from the customer</p></div></div>
            <div className="customer-info-grid"><div><small>Customer</small><strong>{ticket.customerName}</strong></div><div><small>Email</small><a href={`mailto:${ticket.customerEmail}`}>{ticket.customerEmail}</a></div></div>
            <div className="message-content">{ticket.message}</div>
          </section>
          <section className="panel detail-panel">
            <div className="panel-heading"><div><h2>Classification</h2><p>Compare the original prediction with the current support assessment.</p></div>
              <Button variant="secondary" disabled={isSaving} onClick={() => { if (window.confirm("Run AI triage again? The original prediction and correction history will be preserved.")) void runMutation(() => ticketService.retriage(ticket.id, csrfToken ?? ""), "Triage completed and ticket refreshed."); }}>{isSaving ? "Updating…" : "↻ Re-run triage"}</Button>
            </div>
            <div className="classification-comparison"><ClassificationCard title={ticket.triageHistory[0]?.provider === "rule_based" ? "Original fallback prediction" : "Original AI prediction"} value={ticket.originalAiPrediction} tone="muted" /><ClassificationCard title="Current classification" value={ticket.currentClassification} /></div>
            <div className="triage-meta"><span>Triage source <strong>{ticket.triageProvider === "rule_based" ? "Rule-based fallback" : ticket.triageProvider === "none" ? "Not triaged" : ticket.triageProvider === "gemini" ? "Gemini AI" : "OpenAI"}</strong></span>{ticket.triageModel && <span>Model <strong>{ticket.triageModel}</strong></span>}<span>Triage status <strong>{ticket.triageStatus}</strong></span><span>Recovery attempts <strong>{ticket.triageRecoveryAttempts ?? 0}</strong></span><span>Latest duration <strong>{ticket.triageDuration === null ? "—" : `${ticket.triageDuration} ms`}</strong></span>{ticket.triageFailureCategory && <span>Last failure <strong>{ticket.triageFailureCategory.replaceAll("_", " ")}</strong></span>}</div>
          </section>
          <section className="panel detail-panel">
            <div className="panel-heading"><div><h2>Correct classification</h2><p>Changes are saved to the human review history.</p></div></div>
            <form className="form-stack correction-form" onSubmit={(event) => { event.preventDefault(); void runMutation(() => ticketService.correct(ticket.id, draft, csrfToken ?? ""), "Classification saved."); }}>
              <div className="form-grid-three">
                <label className="field"><span>Category</span><select value={draft.category} onChange={(event) => setDraft((current) => current && ({ ...current, category: event.target.value as TicketCategory }))}>{categories.map((value) => <option key={value} value={value}>{value.replaceAll("_", " ")}</option>)}</select></label>
                <label className="field"><span>Priority</span><select value={draft.priority} onChange={(event) => setDraft((current) => current && ({ ...current, priority: event.target.value as TicketPriority }))}>{priorities.map((value) => <option key={value} value={value}>{value}</option>)}</select></label>
                <label className="field"><span>Sentiment</span><select value={draft.sentiment} onChange={(event) => setDraft((current) => current && ({ ...current, sentiment: event.target.value as TicketSentiment }))}>{sentiments.map((value) => <option key={value} value={value}>{value}</option>)}</select></label>
              </div>
              <label className="field"><span>Issue summary</span><textarea rows={3} maxLength={300} minLength={5} required value={draft.summary} onChange={(event) => setDraft((current) => current && ({ ...current, summary: event.target.value }))} /></label>
              <div><Button type="submit" disabled={isSaving}>{isSaving ? "Saving…" : "Save classification"}</Button></div>
            </form>
          </section>
        </div>
        <aside className="detail-side-column">
          <section className="panel detail-panel status-panel">
            <div className="panel-heading"><div><h2>Ticket status</h2><p>Update the support workflow state.</p></div></div>
            <label className="field"><span>Status</span><select disabled={isSaving} value={ticket.status} onChange={(event) => {
              const nextStatus = event.target.value as TicketStatus;
              if (nextStatus === "resolved" && !window.confirm("Mark this ticket as resolved?")) return;
              void runMutation(() => ticketService.setStatus(ticket.id, nextStatus, csrfToken ?? ""), "Ticket status updated.");
            }}>{statuses.map((value) => <option key={value} value={value}>{value.replaceAll("_", " ")}</option>)}</select></label>
          </section>
          <section className="panel detail-panel">
            <div className="panel-heading"><div><h2>Status history</h2><p>Recorded status changes and the staff member who made them.</p></div></div>
            <StatusHistory entries={statusHistory} />
          </section>
          <section className="panel detail-panel"><div className="panel-heading"><div><h2>Triage history</h2><p>Every recorded AI or fallback run</p></div></div>
            {ticket.triageHistory.length ? <ol className="timeline">{[...ticket.triageHistory].reverse().map((run, index) => <li className="timeline-item" key={`${run.triagedAt}-${index}`}><span className={`timeline-marker ${run.provider === "rule_based" ? "timeline-marker-fallback" : ""}`} aria-hidden="true">{run.provider === "rule_based" ? "R" : "AI"}</span><div className="timeline-body"><div className="timeline-heading"><strong>{run.provider === "rule_based" ? "Rule-based fallback" : "AI triage"}{run.model ? ` · ${run.model}` : ""}</strong><time dateTime={run.triagedAt}>{formatDateTime(run.triagedAt)}</time></div><p>{run.classification.category.replaceAll("_", " ")} · {run.classification.priority} · {run.classification.sentiment}</p><small>{run.durationMs} ms overall · {run.aiAttempts} provider request{run.aiAttempts === 1 ? "" : "s"}{run.failureCategory ? ` · fallback: ${run.failureCategory.replaceAll("_", " ")}` : ""}</small></div></li>)}</ol> : <p className="muted-text">No triage runs recorded.</p>}
          </section>
          <section className="panel detail-panel"><div className="panel-heading"><div><h2>Correction history</h2><p>Human classification changes</p></div></div><CorrectionTimeline corrections={corrections} /></section>
          <section className="panel detail-panel">
            <div className="panel-heading"><div><h2>Internal notes</h2><p>Visible to the support team only.</p></div></div>
            {notes.length ? <ol className="internal-note-list">{notes.map((note) => <li className="internal-note" key={note.id}><div><strong>{note.author.name}</strong><time dateTime={note.createdAt}>{formatDateTime(note.createdAt)}</time></div><p>{note.body}</p></li>)}</ol> : <p className="muted-text internal-note-empty">No internal notes yet.</p>}
            <form className="form-stack internal-note-form" onSubmit={(event) => {
              event.preventDefault();
              if (!noteDraft.trim() || !csrfToken) return;
              void runMutation(async () => {
                await ticketService.addNote(ticket.id, noteDraft.trim(), csrfToken);
                setNoteDraft("");
              }, "Internal note added.");
            }}>
              <label className="field"><span>Add a note</span><textarea rows={3} maxLength={2000} required value={noteDraft} onChange={(event) => setNoteDraft(event.target.value)} placeholder="Add context for another support team member…" /></label>
              <div><Button type="submit" disabled={isSaving || !csrfToken || !noteDraft.trim()}>{isSaving ? "Saving…" : "Add internal note"}</Button></div>
            </form>
          </section>
        </aside>
      </div>
    </>
  );
}
