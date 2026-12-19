import Link from "next/link";
import { PublicTicketForm } from "@/features/tickets/public-ticket-form";

const customerBenefits = [
  { number: "01", title: "A clear place to start", description: "Tell us what you need from your customer workspace." },
  { number: "02", title: "Updates that stay together", description: "Keep your support requests and their status in one place." },
  { number: "03", title: "People behind every answer", description: "Our support team reviews requests and follows up with care." },
];

export default function HomePage() {
  return (
    <main className="public-page saas-landing">
      <header className="public-header">
        <Link href="/" className="brand-lockup" aria-label="Mission Sustainability home">
          <span className="brand-mark" aria-hidden="true">M</span>
          <span><strong>Mission</strong><small>SUSTAINABILITY</small></span>
        </Link>
        <nav className="landing-nav" aria-label="Main navigation">
          <span className="landing-nav-note">Support, made more human.</span>
          <Link href="/login" className="public-login-button">Support Team Login <span aria-hidden="true">↗</span></Link>
        </nav>
      </header>

      <section className="landing-hero">
        <div className="landing-copy">
          <span className="public-overline"><i /> YOUR SUPPORT, IN ONE PLACE</span>
          <h1>Good support<br />should feel <em>simple.</em></h1>
          <p>Tell us what happened and our support team will take it from here. You can submit a request without creating an account.</p>
          <div className="landing-actions">
            <Link href="#submit-ticket" className="landing-primary-action">Contact support <span aria-hidden="true">→</span></Link>
            <span className="landing-action-note">No account needed to send a request.</span>
          </div>
          <div className="landing-trust"><span className="promise-icon" aria-hidden="true">✦</span><span><strong>Thoughtful help, without the runaround</strong><small>Your requests stay together so you can follow their progress.</small></span></div>
        </div>

        <div className="landing-preview" aria-label="How customer support works">
          <div className="preview-topline"><span><i /> CUSTOMER WORKSPACE</span><span className="preview-sparkle" aria-hidden="true">✦</span></div>
          <div className="preview-heading"><span className="preview-icon" aria-hidden="true">✉</span><div><strong>Support that keeps up</strong><small>Everything you need, in one calm place.</small></div></div>
          <div className="preview-steps">
            <div className="preview-step"><span className="preview-step-number">1</span><div><strong>Tell us what you need</strong><small>Send a request in a couple of minutes.</small></div><span className="preview-step-mark" aria-hidden="true">✓</span></div>
            <div className="preview-step"><span className="preview-step-number">2</span><div><strong>Get a ticket ID</strong><small>Keep it for your records.</small></div><span className="preview-step-mark" aria-hidden="true">↗</span></div>
            <div className="preview-step"><span className="preview-step-number">3</span><div><strong>Our team takes it from here</strong><small>A support person will review your request.</small></div><span className="preview-step-mark" aria-hidden="true">⌁</span></div>
          </div>
          <Link href="#submit-ticket" className="preview-signin-link">Start a support request <span aria-hidden="true">→</span></Link>
          <div className="preview-footnote"><span aria-hidden="true">●</span> No sign-in required</div>
        </div>
      </section>

      <section className="landing-ticket-section" id="submit-ticket" aria-labelledby="ticket-form-title">
        <div className="landing-ticket-copy">
          <span className="public-overline"><i /> HERE TO HELP</span>
          <h2 id="ticket-form-title">Let’s get this<br /><em>sorted together.</em></h2>
          <p>Share a few details and we’ll make sure your request reaches the right support team.</p>
          <div className="landing-trust"><span className="promise-icon" aria-hidden="true">✦</span><span><strong>A real person is on it</strong><small>Our support team reviews every request and follows up by email.</small></span></div>
        </div>
        <div className="public-form-card landing-ticket-card">
          <div className="form-card-heading"><span className="form-card-icon" aria-hidden="true">✉</span><div><h2>Contact support</h2><p>Usually takes about 2 minutes</p></div></div>
          <PublicTicketForm />
        </div>
      </section>

      <section className="landing-benefits" aria-labelledby="benefits-title">
        <div className="benefits-heading"><span className="public-overline">A BETTER SUPPORT ROUTINE</span><h2 id="benefits-title">Less chasing. More clarity.</h2></div>
        <div className="benefit-grid">{customerBenefits.map((benefit) => <article className="benefit-card" key={benefit.number}>
          <span>{benefit.number}</span><h3>{benefit.title}</h3><p>{benefit.description}</p>
        </article>)}</div>
      </section>

      <section className="landing-bottom-cta"><div><span className="public-overline"><i /> READY WHEN YOU ARE</span><h2>Need help? We’re listening.</h2><p>Send a request without signing in. Support staff can use the team login above.</p></div><Link href="#submit-ticket" className="public-login-button">Submit a request <span aria-hidden="true">↗</span></Link></section>

      <footer className="public-footer"><span>Mission Sustainability</span><span>Support that moves things forward.</span></footer>
    </main>
  );
}
