# Mission Sustainability Ticket Triage

Mission Sustainability Ticket Triage is a support workflow for collecting customer issues, creating an initial classification, and helping support staff resolve tickets. It addresses the delay and inconsistency of manually reading and routing every incoming request. Customers can submit without an account; registered customers can track their own tickets.

## Features and roles

- **Customer:** submit a public ticket or sign in to view and submit tickets belonging to the verified account.
- **Agent:** work the searchable and paginated queue, review ticket details, change status, add internal notes, correct classifications, and retry failed triage.
- **Admin:** use all staff ticket features, view analytics, and create, activate, or deactivate agents.
- Every ticket has a generated ID, validated customer fields, status, and triage metadata. Staff identity and ticket ownership are enforced by the server.

## Architecture

- `client/`: Next.js App Router, React, TypeScript, and Tailwind CSS.
- `server/`: Express, TypeScript, Mongoose, Zod, JWT, bcryptjs, and provider integrations.
- MongoDB stores users, tickets, prediction runs, corrections, reviews, status events, notes, and OTP/nonce challenges.
- HTTP controllers call services; services apply business rules; repositories handle persistence. Middleware handles authentication, role checks, request validation, CSRF, and error responses.
- MongoDB transactions require a replica set. The test suite uses an isolated in-memory replica set.

```text
client/src/       pages, components, features, API client, and UI tests
server/src/       routes, controllers, services, models, repositories, integrations, and tests
e2e/              Playwright browser journeys and isolated test harness
```

## AI triage and history

Gemini is the default provider, with `gemini-3.5-flash-lite` as its default model. Set `AI_PROVIDER=openai` to explicitly select OpenAI; the application does not silently switch providers. The selected provider's response is parsed and checked against the classification schema. Provider calls have a timeout and bounded attempts. If the selected provider is unavailable, misconfigured, or continues to return invalid output after retries, deterministic rule-based triage is used and labelled `rule_based`.

Ticket text is treated as untrusted classification data. The prompt defines the classification task, provides customer fields as serialized content, and gives the model no tools or privileged application access. Valid prediction runs retain provider, model, attempt, timing, and result metadata. Re-triage adds a run without replacing the original prediction. A human correction/review is linked to the exact prediction run when the reference exists. Status changes are stored with server-derived actor, previous and new status, source, and timestamp. Historical records without event references are retained and excluded from event comparisons where the reference is required.

The ticket recovery worker retries durable pending triage work using bounded recovery attempts and leases. Staff can request re-triage for failed tickets. Correction and status records are written with their ticket updates in MongoDB transactions.

## Analytics definitions

Analytics are admin-only and use UTC windows with an inclusive start and exclusive end. Ticket totals, category/priority/sentiment distributions, and creation trends use ticket creation time and current ticket values. AI run and attempt metrics use triage events; retries count as attempts, while re-triage runs are separate runs. AI unavailability rate is failed provider attempts divided by provider attempts. AI success rate is successful provider attempts divided by provider attempts. Fallback rate is fallback runs divided by recorded triage runs. Zero denominators produce zero-valued rates.

Correction rate is unique prediction events marked as corrected divided by unique linked prediction events reviewed in the selected review-event window. A confirming review is not a correction. Reviews without a resolvable prediction reference are excluded from this rate and counted as unlinked historical reviews. Agreement metrics compare the review against the linked provider-backed prediction on category, priority, and sentiment; they describe the reviewed subset, not overall model accuracy.

## Requirements and local setup

- Node.js 22 or newer and npm.
- A MongoDB replica set, local or remotely accessible. Docker Compose configuration is provided but was not verified in this environment.
- Optional Gemini or OpenAI credentials for live provider-backed triage. With no usable provider configuration, triage uses the documented fallback.

1. Install from the repository root:

   ```sh
   npm ci
   ```

2. Copy the tracked placeholder files and set private local values:

   ```sh
   cp .env.example .env
   cp client/.env.local.example client/.env.local
   ```

   Set a random `JWT_SECRET` of at least 32 characters in the root `.env`. To bootstrap the first admin, set both `INITIAL_ADMIN_EMAIL` and `INITIAL_ADMIN_PASSWORD`; the password must meet the configured minimum. Bootstrap runs only when no admin exists and does not reset an existing admin. Keep `.env` and `client/.env.local` private and untracked.

3. Start MongoDB with replica-set support. For a local single-node replica set, initialize it once if required:

   ```sh
   mongosh --eval 'rs.initiate()'
   ```

   Or start the supplied Compose stack (Docker Engine/Compose required):

   ```sh
   docker compose up --build
   ```

   Compose configuration and container behavior have not been verified here. The application is not deployed by this repository.

4. For host development, use separate terminals from the repository root:

   ```sh
   npm run dev:server
   npm run dev:client
   ```

   The client defaults to `http://localhost:3000`; the API defaults to `http://localhost:4000/api`.

## Environment variables

Variable names and placeholder values are maintained in [`.env.example`](.env.example) and [`client/.env.local.example`](client/.env.local.example). Main settings:

| Names | Purpose |
| --- | --- |
| `NODE_ENV`, `PORT`, `CLIENT_ORIGIN` | Runtime mode, API port, and trusted browser origin. |
| `MONGODB_URI`, `MONGODB_SERVER_SELECTION_TIMEOUT_MS` | MongoDB replica-set connection and connection timeout. |
| `JWT_SECRET`, `JWT_ACCESS_TOKEN_TTL_SECONDS`, `COOKIE_SAME_SITE` | Signed session configuration and cookie policy. |
| `INITIAL_ADMIN_NAME`, `INITIAL_ADMIN_EMAIL`, `INITIAL_ADMIN_PASSWORD` | Optional paired first-admin bootstrap values. |
| `OTP_TTL_SECONDS`, `OTP_RESEND_COOLDOWN_SECONDS` | Email code lifetime and per-email resend cooldown. |
| `GOOGLE_CLIENT_ID`, `NEXT_PUBLIC_GOOGLE_CLIENT_ID` | Google web client ID used for server verification and the browser sign-in control. The public-prefixed value is an identifier, not a secret. |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_SECURE`, `SMTP_USER`, `SMTP_PASSWORD`, `SMTP_FROM` | SMTP settings for OTP delivery. |
| `AI_PROVIDER`, `AI_API_KEY`, `AI_MODEL`, `AI_TIMEOUT_MS`, `AI_MAX_ATTEMPTS` | Explicit provider selection, server-only provider key, optional model override, timeout, and bounded attempts. Defaults are Gemini and `gemini-3.5-flash-lite`. |
| `NEXT_PUBLIC_API_URL` | Browser-visible API base URL; it must not contain credentials. |

See the example files for default values. Never put provider or SMTP secrets in a `NEXT_PUBLIC_*` variable or commit local environment files.

## API and interactive documentation

With the local services running:

- API base: `http://localhost:4000/api`
- OpenAPI JSON: `http://localhost:4000/api/docs/openapi.json`
- Swagger UI: `http://localhost:3000/api-docs`

The interactive UI loads Swagger UI assets from jsDelivr and therefore requires network access to that CDN. The OpenAPI JSON is served by the API itself. The API uses HTTP-only access cookies. State-changing authenticated calls require the signed CSRF cookie value in `X-CSRF-Token`; authentication and mutations also enforce the configured origin. See the OpenAPI contract for route roles, request schemas, response shapes, and error format.

## Tests, checks, and production builds

Run from the repository root:

```sh
npm test
npm run test:e2e
npm run typecheck:server
npm run typecheck:client
npm run typecheck:test
npm run typecheck:e2e
npm run lint
npm run build:server
npm run build --workspace client -- --webpack
npm audit
git diff --check
```

Server tests use MongoDB Memory Server in replica-set mode and mocked AI/email integrations. Client tests cover component and API-client behavior. The Playwright harness starts the actual client and server with a fresh in-memory replica set, synthetic data, and a local SMTP capture service; it expects Google Chrome at `/Applications/Google Chrome.app/Contents/MacOS/Google Chrome` on this setup. Browser tests do not verify Gmail, hosted Google OAuth, or live AI provider calls. The verified production client build uses Next.js webpack mode; the default Turbopack build was blocked by this environment's local process/port restrictions.

## Security and operational limitations

See [`SECURITY_AUDIT.md`](SECURITY_AUDIT.md) for the source review and dependency audit. The last successful `npm audit` after dependency updates reported zero vulnerabilities; the Phase 7 recheck could not reach a fresh registry response. Live Gmail delivery, live Google OAuth, and live provider-backed triage have not been verified. Docker Compose was not built or run. The default rate limiter uses in-memory state and needs a shared store for a multi-instance deployment. Production deployment still requires HTTPS, production MongoDB access controls and backups, secrets management, monitoring, log retention, and an intentionally configured trusted-proxy policy. No deployment URL is configured.
