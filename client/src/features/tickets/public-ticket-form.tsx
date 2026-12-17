"use client";

import { useRef, useState, type FormEvent } from "react";
import Link from "next/link";
import { ticketService } from "@/services/ticket-service";
import { validateCustomerTicket, type CustomerTicketErrors, type CustomerTicketInput } from "@/lib/validation";
import { createSubmissionGate } from "@/lib/submission-gate";
import { Button } from "@/components/ui/button";
import { InlineAlert } from "@/components/ui/feedback";

const blankForm: CustomerTicketInput = { customerName: "", customerEmail: "", subject: "", message: "" };

export function PublicTicketForm() {
  const [form, setForm] = useState(blankForm);
  const [errors, setErrors] = useState<CustomerTicketErrors>({});
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [ticketId, setTicketId] = useState<string | null>(null);
  const [requestError, setRequestError] = useState<string | null>(null);
  const submissionGate = useRef(createSubmissionGate());

  function updateField(field: keyof CustomerTicketInput, value: string) {
    setForm((current) => ({ ...current, [field]: value }));
    setErrors((current) => ({ ...current, [field]: undefined }));
    setRequestError(null);
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (isSubmitting) return;
    const validation = validateCustomerTicket(form);
    setErrors(validation);
    if (Object.keys(validation).length > 0) return;
    if (!submissionGate.current.acquire()) return;

    setIsSubmitting(true);
    setRequestError(null);
    try {
      const result = await ticketService.submit({
        customerName: form.customerName.trim(),
        customerEmail: form.customerEmail.trim().toLowerCase(),
        subject: form.subject.trim(),
        message: form.message.trim(),
      });
      setTicketId(result.ticketId);
    } catch (error) {
      setRequestError(error instanceof Error ? error.message : "We could not submit your ticket. Please try again.");
    } finally {
      submissionGate.current.release();
      setIsSubmitting(false);
    }
  }

  if (ticketId) {
    return (
      <section className="ticket-confirmation" aria-live="polite">
        <span className="confirmation-check" aria-hidden="true">✓</span>
        <p className="eyebrow">TICKET SUBMITTED</p>
        <h2>We have your request.</h2>
        <p>Your message is safely in our support queue. Keep this ticket ID for your records.</p>
        <div className="ticket-id-display"><span>Ticket ID</span><strong>{ticketId}</strong></div>
        <Button type="button" variant="secondary" onClick={() => { setForm(blankForm); setTicketId(null); }}>Submit another request</Button>
      </section>
    );
  }

  return (
    <form className="form-stack" onSubmit={(event) => void submit(event)} noValidate>
      {requestError && <InlineAlert>{requestError}</InlineAlert>}
      <div className="form-grid-two">
        <label className="field">
          <span>Your name</span>
          <input autoComplete="name" required maxLength={120} value={form.customerName} onChange={(event) => updateField("customerName", event.target.value)} aria-invalid={Boolean(errors.customerName)} aria-describedby={errors.customerName ? "name-error" : undefined} placeholder="e.g. Alex Morgan" />
          {errors.customerName && <small className="field-error" id="name-error">{errors.customerName}</small>}
        </label>
        <label className="field">
          <span>Email address</span>
          <input autoComplete="email" type="email" required maxLength={254} value={form.customerEmail} onChange={(event) => updateField("customerEmail", event.target.value)} aria-invalid={Boolean(errors.customerEmail)} aria-describedby={errors.customerEmail ? "email-error" : undefined} placeholder="you@example.com" />
          {errors.customerEmail && <small className="field-error" id="email-error">{errors.customerEmail}</small>}
        </label>
      </div>
      <label className="field">
        <span>Subject</span>
        <input required maxLength={200} value={form.subject} onChange={(event) => updateField("subject", event.target.value)} aria-invalid={Boolean(errors.subject)} aria-describedby={errors.subject ? "subject-error" : undefined} placeholder="What can we help with?" />
        {errors.subject && <small className="field-error" id="subject-error">{errors.subject}</small>}
      </label>
      <label className="field">
        <span>How can we help?</span>
        <textarea required maxLength={10000} rows={6} value={form.message} onChange={(event) => updateField("message", event.target.value)} aria-invalid={Boolean(errors.message)} aria-describedby={errors.message ? "message-error message-count" : "message-count"} placeholder="Share a few details so our team can help you faster." />
        <span className="field-meta"><small>{errors.message && <span className="field-error" id="message-error">{errors.message}</span>}</small><small id="message-count">{form.message.length.toLocaleString()} / 10,000</small></span>
      </label>
      <div className="form-footer">
        <p>Our team will follow up at the email address you provided.</p>
        <Button type="submit" disabled={isSubmitting} className="submit-ticket-button">{isSubmitting ? <><span className="button-spinner" />Sending…</> : <>Send support request <span aria-hidden="true">→</span></>}</Button>
      </div>
      <p className="staff-link">Are you on the support team? <Link href="/login">Sign in</Link></p>
    </form>
  );
}
