import Link from "next/link";
import { PublicTicketForm } from "@/features/tickets/public-ticket-form";

export default function HomePage() {
  return (
    <main className="public-page">
      <header className="public-header">
        <Link href="/" className="brand-lockup"><span className="brand-mark">M</span><span><strong>Mission</strong><small>SUSTAINABILITY</small></span></Link>
        <Link href="/login" className="public-signin">Support team sign in <span aria-hidden="true">↗</span></Link>
      </header>
      <section className="public-hero">
        <div className="public-intro">
          <span className="public-overline"><i /> HERE TO HELP</span>
          <h1>Let’s get this<br /><em>sorted together.</em></h1>
          <p>Tell us what happened and our support team will take it from here. We’ll send a confirmation with a ticket ID for your records.</p>
          <div className="public-promise"><span className="promise-icon">✦</span><span><strong>A real person is on it</strong><small>Our team reviews every request and will follow up by email.</small></span></div>
        </div>
        <div className="public-form-card">
          <div className="form-card-heading"><span className="form-card-icon">✉</span><div><h2>Contact support</h2><p>Usually takes about 2 minutes</p></div></div>
          <PublicTicketForm />
        </div>
      </section>
      <footer className="public-footer"><span>Mission Sustainability</span><span>Your support request is handled securely.</span></footer>
    </main>
  );
}
