# Submission Checklist

Status reflects the latest local verification on 2026-12-19. “Verified” means the listed source path or automated check was exercised; it does not imply production deployment or external provider verification.

## Completed and verified

- [x] Customer, agent, and admin workflows are documented in `README.md`.
- [x] Security controls, dependency audit result, and remaining risks are documented in `SECURITY_AUDIT.md`.
- [x] Environment setup refers to placeholder templates only; no deployment URL or credentials are included.
- [x] OpenAPI JSON and Swagger UI routes are documented. The OpenAPI route test checks the implemented API path/method set, selected request/response schemas, cookie security scheme, and audit-history fields.
- [x] Server tests: **63 passed**.
- [x] Client tests: **16 passed**.
- [x] Playwright: **4 browser journeys passed** against the actual frontend and backend using an isolated in-memory MongoDB replica set, synthetic records, and local SMTP capture.
- [x] TypeScript checks: server, client, server tests, and E2E passed.
- [x] ESLint passed with zero warnings.
- [x] Server production build passed.
- [x] Client production build passed using `next build --webpack`.
- [x] `git diff --check` passed.
- [x] Last successful `npm audit --json` reported **0 vulnerabilities** (149 production, 259 development, and 104 optional dependency entries).
- [x] No deployment or publish action was performed.

## Partially verified

- [~] Browser journeys use real browser interactions and backend requests, but OTP delivery is captured by a local test SMTP sink. They do not verify Gmail delivery or hosted Google sign-in.
- [~] Gemini and OpenAI integration behavior is covered with mocked provider responses. No genuine external AI request was made for this final verification.
- [~] OpenAPI JSON is served and contract-tested. Swagger UI is a client route that loads Swagger UI assets from jsDelivr, so its interactive explorer requires CDN access; the raw contract remains directly available.
- [~] Docker configuration exists, but Docker Compose was not built or run. Container startup, Mongo replica-set initialization, and networking are therefore unverified.
- [~] The default Next.js Turbopack production build hit this environment's process/port restriction. The webpack production build passed and is the verified build command for this workspace.
- [~] The Phase 7 `npm audit --json` retry could not reach a fresh registry response; the npm audit endpoint reset the connection (`ECONNRESET`). The zero-vulnerability result is from the previous successful audit after dependency updates.
- [~] Browser tests use a local Chrome executable path configured in the E2E harness; another OS/browser installation may need that path adjusted.

## Unverified external and production requirements

- [ ] Verify Gmail or the selected SMTP provider in a controlled external environment.
- [ ] Verify live Google OAuth with a configured web client and authorized origin.
- [ ] Verify live Gemini/OpenAI credentials, model availability, quotas, and provider data-handling requirements.
- [ ] Build and run Docker Compose where Docker Engine is available.
- [ ] Before production, configure HTTPS, secret management, MongoDB access controls and backups, shared rate limiting for multiple instances, trusted proxy behavior, monitoring, and log retention.
- [ ] Choose and configure a deployment platform if deployment is required. No deployment URL is configured.

## Manual submission preparation

- [ ] Review the private local environment values yourself; do not add local `.env` files to the submission.
- [ ] Confirm required external accounts/credentials and production infrastructure with the project owner.
- [ ] If the submission requires a hosted URL or live external-provider proof, arrange that separately; it was not part of the verified local result.
