# Deployment: frontend, API and workers

Updated 2026-11-27. Start with a combined app unless you need separate frontend and API releases. This repository supports both. Provider templates require your account, repository/image, domains and secrets; they have not been applied to a cloud account.

| Host | Frontend + API | Entry/config |
| --- | --- | --- |
| Vercel | Next.js pages + Node route handlers | `frontend/vercel.json`, [Vercel guide](VERCEL.md) |
| Render | Combined Docker web service, or two services | [render.yaml](../render.yaml) |
| Railway | Docker service; optional current IaC | [.railway/railway.ts](../.railway/railway.ts) |
| AWS | ECR image deployed to App Runner | [App Runner JSON](aws/apprunner.json) |

## Workspace build context

Install once from the repository root (`npm ci`). Root `npm run build` builds `frontend/`; output is `frontend/.next`. Container builds keep the repository root as their context so both packages and shared contracts are included. Render, Railway and App Runner use the updated root Dockerfile; do not set their build context to a single workspace.

For Vercel, set the project **Root Directory to `frontend`** and enable **Include source files outside of the Root Directory in the Build Step**. Keep the root lockfile and all three workspace manifests in Git. The app config is `frontend/vercel.json`; Vercel's Next build runs from that workspace. Backend/shared files are included by the monorepo tracing root. This setting is documented in [Vercel monorepos](https://vercel.com/docs/monorepos/monorepo-faq). No Root Directory property is added to vercel.json; configure it in Project Settings.

## Runtime roles

Build the root `Dockerfile` once. `node scripts/start-service.js` selects `SERVICE_MODE`:

| Mode | Responsibility | Runtime configuration |
| --- | --- | --- |
| `combined` (default) | Next pages and API in one process | Google ID, MongoDB, worker URLs/tokens |
| `api` | Node API only, no Next runtime | Same backend configuration + `API_PROXY_TOKEN` |
| `frontend` | Next pages and server-side API proxy | `BACKEND_URL=https://backend-host`, matching `API_PROXY_TOKEN` |

Set `NODE_ENV=production`, `REQUIRE_SHARED_DB=1`. Containers bind `0.0.0.0` and the provider's `PORT`. Production does not move to a different port when busy. No cloud role should use local SQLite. MongoDB must support replica-set transactions (Atlas recommended). `MONGO_URL` and `MONGODB_URI` are aliases; do not set conflicting values. Optional `MONGODB_DB` selects an existing database; otherwise the URI database is used.

Backend requires `GOOGLE_CLIENT_ID`, Mongo URI, `VOICE_SERVICE_URL`, `VOICE_SERVICE_TOKEN`, `OLLAMA_URL`, `OLLAMA_API_KEY`, `OLLAMA_MODEL=qwen3.5:2b`. Public worker URLs must use HTTPS and separate random tokens of at least 32 characters. Full-feature preflight deliberately reports missing workers even though text rules can run without inference. Google Client Secret is not used by GIS credential login. Add the exact frontend HTTPS origin to Google's authorized JavaScript origins.

For a split deployment, run one `api` service on Render/Railway/App Runner and use either a Vercel frontend or a second Docker service in `frontend` mode. Set the frontend-only environment from [.env.frontend.example](.env.frontend.example). The backend URL is an origin only, with no path. Do not set `BACKEND_URL` on the backend. Do not attach browser cookies directly across domains. No public CORS allow-all is needed.

## Render

Create a Blueprint from the GitHub repository using root `render.yaml`. Fill each `sync: false` variable in Render. The default standard web service runs both layers, with `/health/ready` as its health probe. Confirm deploy logs and open the generated HTTPS URL. For split hosting, create two Docker services from this repository; choose the runtime role and variables in the table above. Frontend service does not need database or inference secrets. Set health path `/health/ready` on both (frontend proxies backend readiness).

## Railway

Connect the GitHub repository, use the root Dockerfile and the image's default command, set the runtime variables, add an HTTPS domain and `/health/ready` healthcheck with a 120-second deployment startup budget. Start at one replica.

Current Railway docs deprecate `railway.json` for new services. The optional [.railway/railway.ts](../.railway/railway.ts) uses the documented IaC API and preserves UI-managed secret values. It manages the existing `api-planner` service settings; connect its source and populate variables first. Install the isolated SDK with `npm install --prefix .railway`, authenticate/link the Railway CLI, then run `railway config plan` and review before `railway config apply`. Import existing projects with `railway config pull` before adapting this template so unrelated resources are preserved. The SDK/provider plan has not been executed here. Dashboard setup works without the IaC SDK.

## AWS App Runner

Build the root Dockerfile for the target architecture (for example `docker build --platform linux/amd64 -t api-planner:release .`), push to your private ECR repository, and create IAM roles for ECR access and runtime Secrets Manager access. Store backend values in Secrets Manager, one ARN per key. Restrict the runtime role to those ARNs.

Copy [apprunner.json](aws/apprunner.json) outside versioned configuration, replace every `REPLACE_*` field (account, region, immutable image tag, role ARNs and secret ARNs). Run `aws apprunner create-auto-scaling-configuration --cli-input-json file://deploy/aws/autoscaling.json`; insert its returned ARN in the service JSON. Then `aws apprunner create-service --cli-input-json file:///absolute/path/to/completed-service.json`. App Runner creation starts a deployment and incurs hosting charges. Do not run an unresolved template.

The template starts with 1 vCPU / 2 GB and autoscaling bounds 1–3 instances at concurrency 40. These are starting settings, not load-tested capacity. App Runner injects PORT; do not add PORT to its runtime environment map. Split frontend uses the same image, `SERVICE_MODE=frontend`, BACKEND_URL and proxy secret instead of backend-only secrets. API uses `SERVICE_MODE=api` plus the proxy secret. Configure Atlas network access for your actual egress; use a VPC connector/NAT and static egress if required by your security policy.

## Voice and LLM workers

Use the existing [public worker Compose stack](public-workers.compose.yaml) on a Docker-capable VM (including AWS EC2) with a DNS name, ports 80/443, persistent model storage and enough memory for Whisper/Ollama. Follow [VERCEL.md](VERCEL.md) for preparation, Caddy TLS, model initialization and matching tokens. Any of the four app hosts can call those same HTTPS workers. Vercel does not run the Python/Ollama processes.

Alternatively deploy `Dockerfile.voice` and `Dockerfile.llm-gateway` as separate container services. Gateway needs a private Ollama service with a persistent model volume and model pre-pulled; never expose raw Ollama publicly. Require voice token authentication (`VOICE_REQUIRE_AUTH=1`). Treat model readiness separately from app database readiness. Free/local models avoid paid model APIs; the host still bills for compute/storage.

## Verify, scale and roll back

Before publishing: `npm test`, `npm run deploy:bundle`, `npm run docs:check`. Check a private env file using `npm run deploy:check -- --env=/path/to/runtime.env --online` (frontend mode checks backend/token protection; backend mode checks Mongo and workers). No credentials are logged. Run `npm run deploy:smoke -- --origin=https://your-frontend-host` after deployment; then test real Google sign-in, microphone permissions, Mongolian transcription, save/reload, cross-device history and deletion.

Use a shared MongoDB with `DB_POOL_SIZE=5` initially. Budget peak replicas × pool size across every API process and Vercel instance, plus admin/index jobs. Pools have a 5-second queue wait bound and idle connection cleanup. Sessions/revisions/idempotency are shared; sticky sessions are unnecessary. Inference queues are per process; scaling web instances does not expand model capacity. Monitor p95 latency, 429/5xx, DB connections, query plans and worker memory before increasing replicas. Render/Railway scaling is configured in the provider dashboard; AWS autoscaling template and Kubernetes HPA are available. No automatic policy has been activated remotely.

Back up Atlas and test restore before launch. Keep the previous immutable image/deployment available. Roll back application releases through the provider UI/image tag; indexes added here are compatible with old documents and no index/data is dropped. New compressed fields require the current codec-aware backend; do not roll back to a version that cannot decode them. Large-account exports still buffer complete history; see [API limits](../docs/API.md).

Official references checked for this setup: [Render Blueprint](https://render.com/docs/blueprint-spec), [Railway Docker](https://docs.railway.com/builds/dockerfiles), [Railway IaC](https://docs.railway.com/infrastructure-as-code), [Railway IaC reference](https://docs.railway.com/infrastructure-as-code/reference), [App Runner image services](https://docs.aws.amazon.com/apprunner/latest/dg/service-source-image.html), [App Runner environment](https://docs.aws.amazon.com/apprunner/latest/dg/env-variable-manage.html), [AWS service CLI](https://docs.aws.amazon.com/cli/latest/reference/apprunner/create-service.html).
