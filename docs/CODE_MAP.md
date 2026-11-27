# Code map

Source lives in `frontend/` and `backend/`, with shared contracts in `shared/`. Root package scripts coordinate npm workspaces.

One Next.js frontend, one shared Node API implementation, separate optional inference workers. The Next route handlers adapt or proxy the shared API; they are not a second backend implementation.

| Change | Start here | Verification |
| --- | --- | --- |
| Page routing/session gate | `frontend/src/app/`, `frontend/src/App.jsx`, `frontend/src/hooks/use-session.js` | `tests/next.test.js`, `tests/auth.test.js` |
| Sidebar, plan actions | `frontend/src/components/sidebar.jsx`, `frontend/src/components/layout/` | `tests/frontend.test.js`, `tests/plan-delete.test.js` |
| Calendar/filter/search | `frontend/src/components/history-page.jsx`, `frontend/src/components/history-filters.jsx`, `frontend/src/lib/search.js` | `tests/calendar.test.js`, `tests/search.test.js` |
| Composer, voice appearance | `frontend/src/components/planner/composer.jsx`, `frontend/src/lib/voice.js` | `tests/frontend.test.js`, `tests/voice.test.js` |
| Schedule/message state | `frontend/src/hooks/use-planner.js`, `frontend/src/components/schedule.jsx` | `tests/workflow.test.js` |
| HTTP routes | `backend/index.js` | [API contract](API.md), `tests/api.test.js` |
| Login, cookies, nonces | `backend/services/auth.js`, `backend/security.js`, `frontend/src/proxy.js` | `tests/auth.test.js`, `tests/vercel.test.js` |
| Planning and relative dates | `backend/services/planning-workflow.js`, `backend/services/planner.js` | `tests/date-workflow.test.js`, `tests/everyday-workflow.test.js` |
| Language normalization/model | `backend/services/language-model.js`, `backend/services/llm-runtime.js`, `backend/data/scheduling-vocabulary.js` | `tests/everyday-language.test.js`, `tests/language-quality.test.js` |
| Storage | `backend/database.js`, `backend/repositories/mongo.js`, `backend/storage/` | `tests/mongodb.test.js`, `tests/mongo-schema.test.js` |
| Deployment and service roles | `scripts/start-service.js`, `backend/start.js`, `backend/api-start.js` | [Hosting](../deploy/HOSTING.md) |
| Next API adapter / split proxy | `backend/vercel-handler.js`, `backend/api-proxy.js`, `frontend/src/app/api/` | `tests/vercel.test.js`, `tests/deployment-proxy.test.js` |
| Mongolian ASR | `backend/services/voice.js`, `backend/voice/worker.py`, `backend/voice/model.json` | `tests/voice.test.js`, `tests/python/test_voice.py` |
| Protected Ollama gateway | `backend/inference/gateway.js` | `tests/inference-gateway.test.js` |

Search within a row's paths first, e.g. `rg -n 'saveDraft|hasDraft' backend/repositories/mongo.js tests/mongodb.test.js`. Run `rg --files frontend/src/components/planner` only if filenames are unknown. Avoid recursive searches through `node_modules`, `.next`, `.cache`, `.venv`, and `backend/data`.

Local secrets remain in root `.env`; `backend/paths.js` handles workspace cwd and legacy private runtime storage. Build output is `frontend/.next`, development output is `frontend/.next-dev/instances/<port>`. Root `.next`/`.next-dev` directories, if present, are old generated artifacts, not a second frontend.
