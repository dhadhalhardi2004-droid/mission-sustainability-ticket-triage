# Security Audit

Review date: 2026-12-19. This document records a source and regression-test review of the current application. It is not an external penetration test or production infrastructure certification.

## Authentication and authorization

- Password login is limited to active administrators. Passwords are hashed with bcryptjs at the configured cost. Login errors are generic, and bootstrap creates an initial administrator only when no administrator exists; it does not reset an existing password.
- Customers and approved agents can authenticate through email OTP or Google Identity Services. Public registration cannot assign an admin or agent role. Agents must first be created by an administrator.
- Access JWTs are validated for signature, expected algorithm, issuer, audience, expiration, and active user/role state. Role middleware protects staff, admin, and customer routes. Customer ticket queries use the authenticated account identity and verified email; another customer's ticket is not returned.
- Session access uses an HTTP-only cookie. Production cookies use Secure and the `__Host-` naming convention; SameSite is configured. The readable CSRF cookie is signed, and authenticated mutations require its matching `X-CSRF-Token` plus a trusted Origin.

## Passwords, OTP, and Google identity

- Passwords are not returned in API DTOs. First-admin credentials must be configured in the private runtime environment.
- OTP values are stored as keyed hashes, expire, have a per-email resend cooldown and IP-based rate limits, are limited to verification attempts, and are consumed once. OTP delivery failures remove unusable challenges. SMTP sends are bounded by timeouts.
- Google ID tokens are verified by the server against the configured audience and Google signature. The verified email must be marked verified, and the token nonce must match a hashed, short-lived, single-use server nonce. Google identity can create a customer; it cannot provision an administrator or unapproved agent.
- Unit and browser tests cover verifier decisions and use controlled synthetic flows. **Live Google OAuth and Gmail/SMTP delivery have not been verified.** Browser OTP uses a local SMTP capture sink, not Gmail.

## Request handling and abuse controls

- Zod schemas reject malformed, unexpected, and overlong input. JSON request bodies are capped at 16 KiB. Client-supplied Mongo filters or role/ownership values are not accepted by the application routes.
- Global, public ticket, login, OTP, and Google authentication limits are configured. The default rate-limit store is in-memory and does not coordinate across multiple server instances. Configure a shared store and a deliberate trusted-proxy policy before horizontal deployment.
- Express security headers and exact-origin credentialed CORS are enabled. The interactive Swagger UI retrieves static assets from jsDelivr; the API contract itself is served locally.

## AI and sensitive data

- Gemini is the configured default provider; OpenAI remains an explicit supported selection. The application does not silently switch providers. Schema-invalid or failed provider output is retried within configured bounds, then deterministic fallback is recorded as `rule_based`.
- Ticket fields are serialized and framed as untrusted content in the model prompt. The model has no tools, secrets, database access, or privileged application instructions. Provider responses are schema-validated before they can update a ticket.
- Triage metadata records the actual provider/model or fallback source, attempts, timing, and sanitized failure category. Logs omit raw ticket text, provider response payloads, credentials, authorization headers, and connection strings. Startup and database errors log safe metadata rather than raw exception messages.
- Automated AI tests use mocked providers. No live Gemini or OpenAI request is claimed by this review.

## Database integrity and audit history

- Customer ownership is derived on the server. Staff actors for status and correction operations come from the authenticated principal, not request payloads.
- Ticket status changes and their immutable actor/transition events are written in a MongoDB transaction. Classification changes, prediction-linked correction records, and human review records are also transaction-backed. MongoDB must run as a replica set for these flows.
- Each triage run is preserved in ticket history. Corrections and reviews reference the prediction event they address when available. Analytics excludes historical review events that lack a resolvable reference and reports their count instead of inferring a link. Repeated analytics reads do not rewrite those records.
- Durable triage recovery uses bounded attempts and worker leases; shutdown handles a failed poll without leaking an unhandled rejection. Readiness checks return a safe unavailable response when MongoDB is disconnected.

## Dependency audit

The last successful `npm audit --json` completed against the registry after security updates and reported **0 vulnerabilities**: 0 informational, low, moderate, high, or critical findings across 455 dependency entries (149 production, 259 development, 104 optional). A Phase 7 rerun on 2026-12-19 could not refresh that result because the npm audit endpoint reset the connection (`ECONNRESET`). The earlier reported findings were in MongoDB driver dependency paths reached through Mongoose and `mongodb-memory-server`, and in PostCSS through Next.js. Direct dependency updates were made to Mongoose 9.13.6, `mongodb-memory-server` 12.1.0, and Next.js 16.5.3; the last successful audit reports no remaining vulnerable paths. Re-run the audit when registry connectivity is available.

## Verification evidence

- Server: 63 tests passed.
- Client: 16 tests passed.
- Playwright: 4 browser journeys passed with synthetic data, isolated in-memory MongoDB replica set, and local SMTP capture.
- Server/client/test/E2E TypeScript checks and ESLint passed.
- Server production build and client webpack production build passed. The default Turbopack build was blocked by environment process/port restrictions.
- `npm audit` reported 0 vulnerabilities; `git diff --check` passed.

## Remaining risks and unverified integrations

- No live Gmail delivery, live Google OAuth login, or live AI provider request was performed. Provider and authentication tests are mocked or use test-only local services.
- Docker Compose was not built or started, so container networking, replica-set bootstrap, and container health behavior remain unverified.
- Production TLS, secret management, MongoDB network policy/backups, monitoring, retention, and alerting must be provided by the deployment environment. No deployment is configured.
- In-memory rate limiting is suitable only for a single process unless replaced with shared state. Trusted proxy settings must reflect the actual production topology.
- Review scope was repository implementation and test evidence; it does not establish resistance to every attack or replace an independent security assessment.
