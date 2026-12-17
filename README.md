# Mission Sustainability Ticket Triage

A full-stack customer support ticket triage system. Customers can submit tickets without an account. Support staff use a role-protected dashboard to classify, update, and retriage tickets. An AI provider is used when configured; deterministic rule-based triage preserves tickets when it is unavailable.

## Features

- Public ticket intake with validation, rate limiting, generated ticket IDs, and AI/fallback triage.
- Admin and support-agent login with bcrypt password hashes, short-lived JWTs in HTTP-only cookies, signed CSRF tokens, and backend RBAC.
- Searchable, filterable, paginated ticket queue; status and classification changes preserve audit history.
- Admin analytics from MongoDB aggregation, including explicit denominators for correction-based metrics.
- Agent account management, OpenAPI contract, MongoDB replica-set local environment, and automated tests.

## User roles

- **Customer:** submits a ticket without an account and receives the generated ticket ID.
- **Support agent:** signs in to search, filter, classify, update, and retriage tickets.
- **Admin:** has staff access plus analytics and agent account management.

Backend middleware enforces authorization; hiding a frontend link is not treated as a security boundary.

## Stack and architecture

- `client/`: Next.js App Router, React, TypeScript, Tailwind CSS.
- `server/`: Express, TypeScript, Mongoose, Zod, bcryptjs, JWT, OpenAI provider abstraction.
- MongoDB transactions are used for correction and review history, so use a replica set (including for tests and local development).
- Controllers handle HTTP, services contain business rules, repositories persist data, models define schemas, and middleware enforces validation/authentication/authorization/CSRF.

```text
client/src/{app,components,features,hooks,lib,services,types,utils}
server/src/{config,constants,controllers,docs,integrations, middleware,models,repositories,routes,services,tests,types,utils,validators}
```

## Requirements

- Node.js 22 or newer and npm.
- MongoDB replica set, or Docker Compose (Docker Engine and Compose plugin).
- Optional OpenAI API key for provider-backed triage. Without it, ticket intake uses rule-based fallback.

## Local setup

1. Install dependencies from the repository root: `npm ci`.
2. Copy `.env.example` to `.env` and set a unique `JWT_SECRET` (at least 32 characters), `INITIAL_ADMIN_EMAIL`, and `INITIAL_ADMIN_PASSWORD` (at least 12 characters). The first admin is created once only when no admin exists. Restarting does not reset its password.
3. Start MongoDB as a replica set. The provided Compose setup does this:

   ```sh
   docker compose up --build
   ```

   The Compose file reads `.env`; copy `.env.example` first. The app is then available at `http://localhost:3000`, API at `http://localhost:4000/api`, and OpenAPI JSON at `http://localhost:4000/api/docs/openapi.json`.

   Sign in at `/login` with the bootstrap email and password you supplied in your private `.env` file. No demo password is committed. Create support agents from the admin page after signing in.

4. For host-based development instead, ensure `.env` uses a replica-set URI (for example `mongodb://127.0.0.1:27017/mission_sustainability?replicaSet=rs0`), then run in separate terminals:

   ```sh
   npm run dev:server
   npm run dev:client
   ```

   Initialize the local replica set once with `mongosh --eval 'rs.initiate()'` when needed. The API reads the root `.env` while its workspace script runs from `server/`.

## Environment variables

| Variable | Purpose |
| --- | --- |
| `NODE_ENV` | `development`, `test`, or `production`; production cookies are Secure and use `__Host-` names. |
| `PORT` | Express listen port (default `4000`). |
| `CLIENT_ORIGIN` | Exact allowed browser origin and trusted CSRF Origin. |
| `NEXT_PUBLIC_API_URL` | Browser-visible API base URL. Contains no credentials. |
| `MONGODB_URI` | MongoDB connection string; production must use TLS and a replica set. |
| `MONGODB_SERVER_SELECTION_TIMEOUT_MS` | Mongo connection timeout. |
| `JWT_SECRET` | Random secret of at least 32 characters; keep outside source control. |
| `JWT_ACCESS_TOKEN_TTL_SECONDS` | Access cookie/JWT lifetime (60–86400 seconds). |
| `COOKIE_SAME_SITE` | `strict`, `lax`, or `none`; `none` is allowed only with production Secure cookies. |
| `INITIAL_ADMIN_NAME`, `INITIAL_ADMIN_EMAIL`, `INITIAL_ADMIN_PASSWORD` | Optional paired bootstrap credentials; required only for the first startup when no admin exists. |
| `AI_PROVIDER` | Currently `openai`; unsupported values safely use fallback. |
| `AI_API_KEY` | Server-only provider key. Never add it to `NEXT_PUBLIC_*`. |
| `AI_MODEL` | Provider model name. Confirm it is enabled for the configured API project. |
| `AI_TIMEOUT_MS`, `AI_MAX_ATTEMPTS` | Provider timeout and bounded attempt count. |

Never commit `.env`. The example values are placeholders, not credentials.

## API and authentication

All API routes are under `/api`. The machine-readable OpenAPI 3.1 contract is `GET /api/docs/openapi.json`. The access cookie is HTTP-only; the CSRF cookie is readable by the browser and its signed value must be echoed in `X-CSRF-Token` for state-changing authenticated routes. Login and mutations also check the configured `Origin`.

Main routes:

- `POST /auth/login`, `POST /auth/logout`, `GET /auth/me`
- `POST /tickets` (public); `GET /tickets`, `GET /tickets/stats`, `GET /tickets/:id`, `PATCH /tickets/:id/classification`, `PATCH /tickets/:id/status`, `POST /tickets/:id/retriage` (staff)
- `GET /admin/analytics`, `GET|POST /admin/agents`, `PATCH /admin/agents/:id/status` (admin)
- `GET /health`

The API contract documents request/response schemas, cookies, CSRF requirements, query parameters, examples, and common errors.

## Analytics definitions

- AI unavailability rate = failed provider attempts / provider attempts, with retries counted individually.
- Fallback rate = fallback triage runs / all recorded triage runs.
- Correction rate = reviewed tickets changed from the original prediction / reviewed tickets with a prediction.
- Correction-based accuracy = exact category, priority, and sentiment agreement for comparable reviewed, provider-backed tickets. This is a human-reviewed subset and does not estimate accuracy over all tickets. Summary wording is excluded.
- Historical runs created before per-attempt counters or review records were introduced have documented coverage limitations in the analytics response.

## Validation commands

```sh
npm run typecheck:client
npm run typecheck:server
npm run typecheck:test
npm run lint
npm test
npm run build:client
npm run build:server
```

Server integration tests use an isolated in-memory MongoDB replica set and deterministic AI providers. Client tests cover validation, API behavior, and component behavior. For dependency vulnerabilities run `npm audit` from the repository root while connected to the npm registry.

## Known limitations before deployment

- The current E2E suite does not automate browser journeys; browser E2E must be run after Playwright and browser binaries are available. Existing tests are server integration tests and client unit/API tests, not a substitute for browser E2E.
- Express rate limiting uses its default in-memory store. For multiple server instances, configure a shared rate-limit store and a deliberate trusted-proxy policy before public launch.
- Configure TLS termination, production MongoDB credentials/network allowlists/backups, secret management, log collection/retention, and an operations alert path in the deployment environment.
- npm audit could not complete in the current restricted network environment; see `SECURITY_AUDIT.md` for the command output and registry verification blocker.
- Compose and Dockerfiles are provided but could not be built or started in environments without Docker Engine.
- AI provider-backed end-to-end operation requires a valid API key/model. Tests mock providers and never make paid calls.

## Assignment feature map

| Requirement area | Implementation |
| --- | --- |
| Public submission and AI triage/fallback | `client/src/features/tickets/public-ticket-form.tsx`, `server/src/services/ticket.service.ts`, `server/src/services/ticket-triage.service.ts` |
| Authentication and RBAC | `server/src/routes`, `server/src/middleware`, `server/src/services/auth.service.ts` |
| Ticket correction, status, re-triage history | `server/src/services/ticket-management.service.ts`, `server/src/models` |
| Admin analytics and agent management | `server/src/services/admin-analytics.service.ts`, `server/src/services/agent.service.ts` |
| Agent and admin dashboard | `client/src/features/tickets`, `client/src/features/analytics` |
| API documentation and local replica set | `server/src/docs/openapi.ts`, `docker-compose.yml` |
