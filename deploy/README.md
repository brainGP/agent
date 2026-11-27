For current Vercel, Render, Railway and AWS setup, use [HOSTING.md](HOSTING.md). This document retains the local Compose and Kubernetes details.

# Backend deployment and scaling

For Vercel with Next Route Handlers, Atlas and authenticated self-hosted inference workers, use [the Vercel deployment guide](VERCEL.md). `public-workers.compose.yaml` and `Caddyfile` provide the separate HTTPS worker stack.

The default app remains local. No cloud resources or autoscaling policies have been applied. The manifests are deployment templates; update image tags, secrets, storage and HTTPS ingress for your environment.

## Local MongoDB stack

Set `GOOGLE_CLIENT_ID` in `.env`, then run `docker compose up --build`. Compose uses a private single-node MongoDB replica set with zstd compression and a persistent `mongo-data` volume. The app is exposed at loopback port 3000. No MongoDB host port is published. This is a local development stack; production needs authenticated MongoDB/Atlas and HTTPS.

SQLite data migration, persistent native Mongo setup and verification boundaries: [MongoDB storage guide](../docs/mongodb.md). Switching Compose from its previous PostgreSQL service does not import or remove the old volume.

Voice can run as a separate private worker with the model baked into its image:

```dotenv
VOICE_SERVICE_URL=http://voice:8080
```

```sh
docker compose --profile voice up --build
```

The voice image build downloads and converts the pinned Mongolian-tuned Whisper model once; see [voice setup](../docs/voice.md). Audio stays in memory in that worker and is not written to the database. Neither Ollama nor the voice service should be exposed publicly; authenticated traffic goes through the API.

## Move existing SQLite data

First start the updated app in SQLite mode once to upgrade its schema. Stop it, keep a backup of `planner.sqlite` and any WAL files using a SQLite-aware backup, and set an **empty** PostgreSQL destination:

```dotenv
DATABASE_URL=postgres://user:URL_ENCODED_PASSWORD@host:5432/api
DB_PATH=/absolute/path/to/planner.sqlite
```

```sh
npm run migrate:postgres
```

The importer holds a read snapshot and copies all tables in a destination transaction. A non-empty destination is refused; the source is never deleted. It preserves account IDs, ordered messages, drafts, revisions, settings, examples and session hashes. Verify counts and a real account login before switching traffic. A restore drill against a real production database has not been performed here.

## Kubernetes

1. Build/push the API image from `Dockerfile` and speech image from `Dockerfile.voice`, then replace the placeholder image tags in `api.yaml` and `voice.yaml`.
2. Provision a shared authenticated MongoDB replica set/Atlas and create `api-planner-secrets` from the example. Never apply the example placeholders as real credentials. All replicas must use the same MongoDB replica set and Google Client ID.
3. Supply a private Ollama service. `ollama.yaml` is a single warm model-server template with persistent model storage. Pin its image to a tested version/digest for your deployment. Download the model after starting it: `kubectl exec deploy/ollama -- ollama pull qwen3.5:2b`.
4. Apply `api.yaml`, `voice.yaml` and, if desired, `ollama.yaml`. Configure HTTPS ingress separately and add its exact origin in Google Console. An ingress is intentionally not hardcoded to a vendor or invented domain.
5. Ensure the cluster has Metrics Server and a functioning storage/network-policy implementation.

API HPA is **2–6 replicas**, targeting 70% CPU, with declared CPU requests and a scale-down stabilization window. Voice HPA is **1–3 replicas**. These are initial bounds, not load-tested capacity figures. The private voice network policy permits only API pods in the namespace. Restrict the Ollama service similarly in your cluster.

Each API replica defaults to five database connections, so six replicas need up to 30 application connections plus migrations/administration. Queue bounds are per API replica; Ollama is also capped at one parallel request, one loaded model and eight pending requests. Excess work returns 429 with `Retry-After` or an explicit rule fallback when inference is unavailable.

The Ollama template deliberately stays at one replica with a ReadWriteOnce model volume. To expand inference throughput, provide additional independently provisioned inference workers/model volumes and route the private `OLLAMA_URL` service to them. API CPU autoscaling alone cannot increase GPU/model throughput. Local/free refers to no paid LLM API; cluster compute and storage are not unlimited free infrastructure.

Graceful shutdown allows in-flight requests to finish. Liveness is `/health/live`; readiness is `/health/ready` and checks the database. Auth/session persistence and revision checks allow requests to move between API pods without sticky sessions.

Sources: [Kubernetes HPA](https://kubernetes.io/docs/concepts/workloads/autoscaling/horizontal-pod-autoscale/), [Ollama concurrency](https://docs.ollama.com/faq).

## Verification boundary

The PostgreSQL path is integration-tested through `pg` against an embedded PostgreSQL wire server (PGlite), including two separate API processes sharing a login nonce, session, settings and history. This checks the driver/schema/protocol path, not production PostgreSQL failover, TLS, multi-node performance or HPA behavior. The local SQLite/auth/workflow tests also run independently.

Docker, a Kubernetes cluster and Ollama are unavailable in this environment. Container builds, a live model comparison, a real Google consent flow and live autoscaling remain unverified.
