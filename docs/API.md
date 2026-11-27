# API contract

Canonical implementation: [backend/index.js](../backend/index.js). Route handlers in `frontend/src/app/api/` reuse it. No API version prefix. JSON responses and private data use `Cache-Control: no-store`.

| Method | Route | Access / behavior |
| --- | --- | --- |
| GET | `/health/live`, `/health/ready` | Public; ready pings the database |
| GET | `/api/auth/config` | Public; Google client ID and short-lived nonce cookie |
| GET | `/api/auth/session` | Public; user or null |
| POST | `/api/auth/google` | Public; verified GIS credential token + nonce |
| POST | `/api/auth/logout` | Session; revoke session and clear cookies |
| GET, PUT | `/api/settings` | Account settings; PUT requires current revision |
| GET | `/api/system` | Session; model/database/queue diagnostics |
| GET | `/api/voice/status` | Session; ASR readiness |
| POST | `/api/voice/transcribe` | Session; bounded raw audio, no audio stored in MongoDB |
| GET, POST | `/api/conversations` | Account list / create with valid ISO date |
| GET, PATCH, DELETE | `/api/conversations/:id` | Owner; PATCH title/date, DELETE cascades related data |
| PUT | `/api/conversations/:id/draft` | Owner; draft, revision |
| POST | `/api/conversations/:id/messages` | Owner; text, revision, unique requestKey; replay-safe |
| PATCH | `/api/conversations/:id/tasks` | Owner; task edit and revision |
| POST | `/api/conversations/:id/feedback` | Owner; assistant message rating / review note |
| GET | `/api/export` | Owner; complete dataset; `?format=gzip` lossless download |

Cookies are HttpOnly, SameSite=Lax, Secure in production. Account ownership is checked before changes. Updates use revision checks and database transactions; stale writes return 409. Missing/other-owner plans return 404. Missing sessions return 401. Worker saturation can return 429; unavailable infrastructure returns a sanitized error.

JSON body limit: 20,000 decoded characters; planning text/draft limit: 8,000 characters; voice: 4 MiB. Voice has a separate 180-second Vercel route budget. Validate the actual hosting request timeout before enabling long ASR recordings.

Split deployment: browser calls its own frontend `/api/*`. [api-proxy.js](../backend/api-proxy.js) forwards only selected headers, injects `API_PROXY_TOKEN`, checks Origin, refuses redirects and limits request size. Backend accepts forwarded host only after constant-time token validation. API-only startup requires the secret. Never set this token as `NEXT_PUBLIC_*`. Readiness remains public for hosting probes.

Scaling limitation: history listing and exports still materialize account data in memory. Before very large accounts, introduce coordinated server pagination/search and streamed exports; do not silently truncate history, because calendar/search currently need the complete account list. Compression reduces stored payloads, not query count or peak export memory.
