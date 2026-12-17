# Final Submission Checklist

## Application and documentation

- [x] Project overview, architecture, technology stack, features, and user roles documented in `README.md`.
- [x] Prerequisites, local environment setup, environment-variable instructions, and replica-set requirements documented.
- [x] Docker Compose setup documented; Docker verification is blocked in this environment because Docker CLI/Engine are absent.
- [x] OpenAPI JSON URL documented: `http://localhost:4000/api/docs/openapi.json` when running locally.
- [x] Test and verification commands documented.
- [x] First admin setup is documented without committing actual credentials.
- [x] Known limitations and production blockers documented in `README.md` and `SECURITY_AUDIT.md`.
- [x] `.env` is ignored; `.env.example` contains placeholders only.
- [x] No push or deployment performed.

## Verification record (2026-12-18)

- [x] Node and npm inspected: Node `v24.13.1`, npm `11.8.0`.
- [ ] Full npm audit: blocked. Registry configured as `https://registry.npmjs.org/`; direct check failed with `Could not resolve host: registry.npmjs.org`; `npm audit --json` retry failed with `ECONNRESET` from the npm audit endpoint. No dependency changes were made.
- [ ] Playwright browser E2E: blocked. Google Chrome is installed, but Playwright package and browser binaries are not; package registry access prevented installation. No browser E2E result is claimed.
- [ ] Docker Compose build/start: blocked. No Docker CLI, Docker Engine/Desktop app, Podman runtime, or Docker socket was found. Compose, replica-set, API health, browser accessibility, DB transaction, and container-log checks were not run.
- [x] Automated regression: 26 server tests and 11 client tests passed.
- [x] TypeScript checks: client, server, and server tests passed.
- [x] ESLint passed.
- [x] Client and server production builds passed.

## Remaining before release

- [ ] Run `npm audit` with registry connectivity and review the full advisory list.
- [ ] Install/enable Playwright and browser binaries; run the documented customer, staff, admin, role, and logout workflows against isolated test data with deterministic AI.
- [ ] Install/start Docker Engine; build and start Compose; check replica initialization, health, web access, DB transaction behavior, and logs.
- [ ] Configure production TLS, secrets, MongoDB access/backups, shared rate limiting, trusted proxy hops, logging, and monitoring.
