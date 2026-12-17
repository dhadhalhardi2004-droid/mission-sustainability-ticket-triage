# Phase 9 Readiness Audit

Audit date: 2026-12-18. I extracted and read both pages of the uploaded assignment PDF, then compared the full assignment prompt and current source/tests. A source file alone was not treated as proof; “verified” means a relevant test or runtime behavior was exercised.

## Assignment compliance checklist

| Requirement | Status | Evidence / limitation |
| --- | --- | --- |
| Public customer form with name, email, subject, message/description | Implemented and verified | Client validation and form tests; public API integration tests. |
| Validate, normalize email, bound input and create human-readable unique ID | Implemented and verified | Zod schema, Mongo unique index/retry, database tests. |
| Save ticket even when AI fails | Implemented and verified | Provider failure/fallback/persistence tests. |
| AI categories, priorities, sentiment and concise summary | Implemented and verified | Structured schema, provider-mocked tests for allowed and rejected output. |
| Strict provider output validation, timeout, bounded retry, fallback | Implemented and verified | Triage service/provider tests cover malformed/invalid output, timeout/unavailable/rate-limit and attempts. |
| Prompt-injection controls, no tools, urgency not trusted | Implemented and verified | Isolated system prompt, JSON content boundary, no tools, deterministic fallback test. |
| Admin/agent login, bcrypt, JWT, expiration, HTTP-only cookies | Implemented and verified | Auth tests cover success, invalid/expired token, inactive users, cookies. |
| RBAC and no public admin registration | Implemented and verified | Routes apply authentication and role middleware; admin/agent access tests. |
| Secure first-admin bootstrap; no restart password reset | Implemented and verified | Startup bootstrap service test and source; requires configured secret values on first setup. |
| Admin agent create/list/activate/deactivate | Implemented and verified | API tests include creation, duplicate handling, role protections and paging. |
| Ticket queue search/filter/sort/pagination | Implemented and verified | API/database integration tests; regex search is escaped and paginated in MongoDB. |
| Ticket detail includes customer data, original message/prediction, current values and histories | Implemented and verified | DTO selection and detail endpoint test. |
| Corrections preserve original prediction and record agent/time/old/new values | Implemented and verified | Mongo transaction and correction history tests, including no-op review. |
| Valid status transitions and re-triage preserve first prediction/history | Implemented and verified | Integration tests include success/fallback and repeated histories. |
| Admin analytics use actual MongoDB aggregation and date filtering | Implemented and verified | Analytics pipeline and tests cover distributions, periods, zero data and correction metrics. |
| Accuracy/availability/fallback metrics have explicit denominators and limitations | Implemented and verified | API metric definitions, tests and admin UI labels; not universal model accuracy. |
| Responsive public, login, staff dashboard, ticket detail and admin UI | Implemented but needs verification | Client production build and component/API tests pass; no browser E2E visual run. |
| Central API layer, no client token storage, role-aware UI | Implemented and verified | Frontend API/auth tests; backend remains authorization authority. |
| OpenAPI / Swagger contract for every route | Implemented and verified | Added OpenAPI 3.1 JSON endpoint and path coverage test. No Swagger UI is bundled. |
| Docker support and local Mongo transaction-capable replica set | Implemented but needs verification | Dockerfiles and Compose health/init are added; Docker Engine is absent here. |
| Meaningful tests across authentication, ticket, AI, fallback, correction, analytics | Implemented and verified | Existing server integration and client tests; Phase 9 full run below. |
| Browser end-to-end workflows using Playwright | Missing | Playwright/browser binaries are not installed and npm registry access failed. Unit/API tests do not establish browser journey behavior. |
| Production deployment configuration and operational controls | Implemented but needs verification | Secure defaults exist, but production proxy, shared rate-limit store, TLS, secrets, backups, monitoring and deployment platform remain environment work. |

Optional features from the assignment:

| Optional feature | Status | Evidence |
| --- | --- | --- |
| Duplicate ticket detection | Missing | No duplicate detection service/index. |
| Swagger/OpenAPI documentation | Implemented and verified | OpenAPI JSON endpoint with route coverage test; Swagger UI not included. |
| Docker configuration | Implemented but needs verification | Compose and Dockerfiles added; no Docker daemon available to build/run. |
| Online deployment | Missing (intentionally not performed) | User explicitly prohibited deployment in this phase. |

## Security review

| Area | Finding | Action / evidence |
| --- | --- | --- |
| Auth and RBAC | Staff routers authenticate before role-specific actions; admin router requires admin; agent endpoints require admin/agent. | Existing authorization tests cover protected routes and agent rejection. |
| CSRF and CORS | Credentialed CORS uses one configured origin; login and state-changing cookie requests require trusted Origin; mutations compare a signed CSRF cookie/header. | Existing CSRF tests; no permissive wildcard origin found. |
| Cookies/JWT | Access cookie is HTTP-only, production Secure, SameSite-configured, path `/`, and short-lived; JWT issuer/audience/algorithm are checked. | Auth integration tests cover flags/expiry/invalid credentials. Production HTTPS still must be configured. |
| Password/bootstrap | bcryptjs cost 12; generic login errors and dummy hash mitigate enumeration; bootstrap is one-time if an admin exists. | Existing tests and source review. |
| Validation/body size | JSON body limit is 16 KiB; Zod schemas are strict; public message max is 10,000 characters. | Existing endpoint validation tests. |
| Rate limiting | Global and login/public submission limits exist. | For horizontally scaled production, default in-memory rate-limit state is not shared; replace with a shared store. |
| Mongo query safety | Client cannot submit Mongo filters; list fields are enums; text is escaped before regex; writes use strict schemas and selected scalar values. | Source review and query tests; no `sanitizeFilter` override needed for these constructed queries. |
| Sensitive fields/logs | Public user DTO excludes password hash; auth logs do not contain credentials/token; triage logs only provider, attempt and error type. | Source review and response tests. |
| Prompt injection | System prompt separates untrusted user data; provider has no tools; response parsed and schema-validated; fallback independent. | AI reliability tests. |
| Error handling | Central handler returns generic internal errors and does not expose stack traces. | Source review and API tests. |
| Public abuse | Per-IP public submission limit and strict field/size limits. | Production needs a shared rate-limit store, upstream abuse controls, and intentional proxy-IP configuration. |

No confirmed application-level vulnerability was found in the reviewed code. This is a source review, not an external penetration test.

## Dependency audit

`npm audit --json` was run twice, including one permitted network attempt. npm could not contact `https://registry.npmjs.org/-/npm/v1/security/advisories/bulk` (initial DNS failure, then `ECONNRESET`), so the command returned an audit endpoint error rather than a vulnerability report. Consequently no complete severity/package list or npm fix recommendation can be verified from this environment. No blind package upgrades or force overrides were applied.

The installed lockfile versions include Mongoose 8.24.15 and Next.js 15.5.31. The Mongoose release meets published patched thresholds for the reviewed advisories (8.24.7, 8.24.10, and earlier 8.24.1 fixes). Next.js 15.5.31 is the published patched release for the December 15, 2026 advisories affecting versions through 15.5.29. These spot checks do not replace the blocked full npm audit. No blind package upgrades or force overrides were applied. See the [Mongoose prototype-pollution advisory](https://github.com/advisories/GHSA-6972-9mcm-vhwj), [Mongoose sanitizeFilter advisory](https://github.com/advisories/GHSA-25v4-hrwm-qj9f), and [Next.js security release](https://github.com/vercel/next.js/releases/tag/v15.5.31). Re-run `npm audit` with npm registry access before release; apply only non-breaking fixes and repeat tests/builds.

## AI reliability

The existing test suite exercises successful structured triage, all enum values, invalid/missing/malformed results, unavailable provider/configuration, timeouts, retryable rate limits, bounded attempts, deterministic fallback, prompt-injection text, ticket persistence, and original/current prediction distinction. Provider network calls are mocked; no paid API call was made. A live provider credential/model check was not possible or necessary for the deterministic test suite.

## End-to-end test status

No browser E2E was run. Playwright and browser binaries are absent; npm registry access failed, so installing Playwright would not be reliable. Server integration tests use MongoDB Memory Server replica-set mode and mocked AI; client tests exercise components and service requests but do not run the full customer-to-agent-to-admin browser workflows. Treat browser E2E as a pre-deployment blocker.

## Remaining deployment blockers

1. Run `npm audit` against the live registry and review every advisory for the exact lockfile.
2. Add/run Playwright against the Compose stack with isolated database credentials and mocked AI.
3. Build/start Compose on a machine with Docker; verify Mongo replica initialization and transaction-backed correction.
4. Replace in-memory rate limits with a shared store for multi-instance deployment and configure trusted proxy handling only for known proxy hops.
5. Configure HTTPS, production MongoDB/TLS/network rules, secret manager, backups, observability, retention, and alerting.

## Phase 10 local verification record

- macOS tools: Node.js `v24.13.1`, npm `11.8.0`; Google Chrome and Safari are installed.
- Docker check: `docker` is not on PATH; Docker Desktop, OrbStack, Podman, and the usual Docker socket paths are absent. Docker Compose was not attempted because there is no CLI/Engine.
- npm registry check: configured registry is `https://registry.npmjs.org/`. `curl` returned `Could not resolve host: registry.npmjs.org`. `npm audit --json` with registry access requested returned `ECONNRESET` from `/-/npm/v1/security/advisories/bulk`.
- Playwright check: `@playwright/test`, `playwright`, and `playwright-core` are not installed; no Playwright browser cache was found. npm cache had registry metadata entries but no installed package. Installation was blocked by registry connectivity, so browser tests were not added or represented as passing.
- No dependency changes were made. Regression results are recorded in `SUBMISSION_CHECKLIST.md`.
