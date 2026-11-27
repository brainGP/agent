# Verification status

Updated 2026-11-27.

## Frontend/backend workspace migration

Application source now lives in `frontend/`, `backend/` and `shared/`. Dependencies are split across npm workspace manifests with one root lockfile. Production output is `frontend/.next`; root startup coordinates the two layers. Existing private `.env`, databases and model downloads were preserved. The old `server` directory contains legacy runtime data only, selected through `backend/paths.js`.

Verification after the folder move:

- PASS: offline workspace installation and lockfile refresh.
- PASS: root `npm run build` builds the frontend workspace with all API route handlers.
- PASS: UI fixture compilation and all 235 regression tests; zero failures/skips. Includes development launched from the frontend workspace, two separate dev ports/caches, ordinary production Next routes, database migrations and voice guards.
- PASS: function traces remain about 4.5 MiB with no private/local artifacts.
- PASS: documentation checker covers workspace READMEs and current local links.

Deployment root change: Vercel Root Directory must be `frontend`, with outside-root source inclusion enabled. Docker build context remains the repository root. Live provider deployments and container image builds remain unverified.


| Check | Evidence |
| --- | --- |
| Production build | PASS: `npm run build`, Next 16.4.6 webpack |
| Full regressions | PASS: `node scripts/compile-ui.mjs`, then `npm test --ignore-scripts -- --test-reporter=spec`; 235 tests, zero failures/skips |
| Focused deployment/storage/language | PASS: 51 tests including real replica-set persistence, compressed draft and legacy draft round trips, intended date/feedback index plans, proxy Google token login, session cookies, logout and CSRF checks |
| Next production API | PASS: ordinary Next production server exercises actual route handlers and MongoDB; page CSP, authenticated planning, feedback and gzip export |
| Function traces | PASS: `npm run deploy:bundle`; each API/health trace about 4.5 MiB, no private/local artifacts |
| Documentation | PASS: `npm run docs:check`; authored local Markdown links checked |
| Public environment | NOT READY: existing prepared Vercel env still has placeholder voice/LLM endpoint URLs |
| Docker/cloud | NOT TESTED: Docker, AWS, Railway and Vercel CLIs unavailable here; no provider-account resources applied |

Fixed during audit: draft non-whitespace filter, missing date/sort and feedback/delete indexes, bounded pool waits, draft/input compression, vocabulary export mismatch and missing scheduling verb normalization. No production records or old indexes were deleted. Example MongoDB credentials were replaced with placeholders; rotate any real credential previously shared.

Remaining release evidence: real worker DNS/TLS and inference readiness, final Atlas network permissions, actual provider deployment, Google production origin/consent, browser microphone transcription, backup restore and representative load testing. Split proxy login is integration-tested against the real Node API; provider ingress and independently deployed frontend/backend remain unverified. Railway SDK plan is not run. Autoscaling templates are initial bounds, not measured capacity.

Known scale limit: account history and dataset exports are materialized; introduce server search/pagination and streamed exports together before very large accounts. Models are self-hosted; saved feedback/examples do not automatically train model weights.

This directory currently has no Git metadata; no commit or push occurred. Use [HOSTING.md](../../deploy/HOSTING.md) for the exact provider steps and release checks. Future changes must update this evidence table with actual results.
