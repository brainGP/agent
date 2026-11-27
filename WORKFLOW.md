# API workflow, data and local inference

```mermaid
flowchart TD
  A[Google sign-in / sign-up] --> B[Account workspace]
  B --> C[Plan / history / settings]
  C --> D[Persisted draft]
  D --> E[Text or Mongolian voice transcript]
  E --> F[Bounded local LLM request]
  F --> G[Validate intent, times, unknown duration, conflicts]
  G --> H[Atomic revision check + messages + tasks + audit event]
  H --> I[Edit task or rate result]
  I --> J[Private accepted examples]
  J --> F
```

The app does not invent a duration. `10 tsagt gym yvah` stores a start of 600 and `minutes: null`. A later explicit duration or end time can fill it in. A plan date can be changed and saved. Unknown previous end times prompt for the next start rather than assuming a finish.

History uses a month calendar and a selected-day agenda. New plans opened from the calendar preserve the chosen date. Chat titles use the first task names while keeping the original message in history; manually renamed empty plans retain their name.

The main routes are `/plan/:id`, `/history`, and `/settings`. Reloading a route restores its database state. Google authentication is required for every data endpoint. Creating an account, loading a session, changing settings, exporting data and signing out use the same account boundary on every replica.

Drafts for existing saved plans save after 600 ms; fresh unsent plans remain in browser state. Navigation through the app flushes a pending draft before switching pages. Draft writes include the plan revision so an old autosave cannot overwrite a draft cleared by a successful submission. A network error leaves the input available for retry. Database draft updates from different tabs at the same plan revision use last-write-wins; this is not a collaborative editor.

Messages, task edits, date/title changes and feedback advance a plan revision. A stale revision returns 409 and never overwrites the new plan. A message request key prevents a retry from creating the same turn twice. Raw messages, validated interpretations, actual/fallback model information and inference latency remain in the event history. Export includes account settings, conversations, events and learning examples.

## What is saved

| Table | Purpose |
|---|---|
| users | Stable Google subject, name and email |
| auth_sessions / auth_challenges | Hashed sessions and one-time login challenges |
| user_settings | Timezone, default day start, known-task break, private example preference and revision |
| conversations | Account owner, selected date, title, tasks, draft and revision |
| messages | Ordered user/assistant turns, raw text and voice/text provenance |
| events | Ordered interpretations, measured model/fallback metadata and explicit edits |
| message_requests | Per-plan idempotency keys |
| learning_examples | User corrections or positive feedback with source message and snapshot |

A negative rating removes an example from accepted retrieval. Disabling examples stops both new example capture and use of existing examples. Earlier records remain exportable. Only the current account's recent accepted examples enter its prompt, together with up to six recent messages and optional MASSIVE training examples. Other users' records and held-out datasets are excluded.

This is retrieval and feedback collection, not automatic model-weight training. Automatically feeding every generated response back as training truth would reinforce mistakes. No fine-tuning job runs in the background.

## Selected model

The default is **Qwen3.5 2B** through Ollama, with one active inference, four queued requests, a 10-second queue wait and a 45-second inference deadline. Context is limited to 4096 tokens. No paid inference API is used. The choice fits this machine's 8 GB memory constraint more conservatively than a larger model; it is not a measured claim that it is the best Mongolian model.

Sources: [model](https://ollama.com/library/qwen3.5:2b), [structured output](https://docs.ollama.com/capabilities/structured-outputs), [Ollama concurrency](https://docs.ollama.com/faq).

```sh
npm run setup:llm
npm start
```

Install/start [Ollama](https://ollama.com/download) first. The setup command downloads the selected model. `OLLAMA_MODEL=` explicitly disables model inference. `OLLAMA_URL` can point to a private self-hosted service for containers; it is an administrator setting, never supplied by users. Model availability is shown in Settings without exposing credentials.

Compare installed candidates:

```sh
npm run eval:llm -- qwen3.5:2b qwen3.5:4b qwen3:4b
```

The report in `.build/llm-evaluation.json` separates pipeline correctness from model-accepted correctness and latency. A rule fallback does not get credit as a successful LLM result. These are app-authored regression cases already used during development, not an independent benchmark. The command does not silently change your model. Ollama was unavailable here, so no live ranking has been produced.

## Storage and scaling

Local use keeps the existing SQLite file and serializes transactions safely. PostgreSQL uses a connection pool and the same schema/repository API, with each transaction pinned to one client. Authentication challenges, sessions, revisions, examples and idempotency keys live in the shared database, not an API process's memory. See [node-postgres transactions](https://node-postgres.com/features/transactions).

A shared PostgreSQL deployment is required before horizontal scaling. `REQUIRE_SHARED_DB=1` refuses startup without `DATABASE_URL`. Do not give independent SQLite files to multiple API replicas. Readiness executes a database query; liveness only reports process availability.

[Deployment instructions](deploy/README.md) cover Compose, PostgreSQL migration and Kubernetes HPA templates. They prepare scaling but do not provision a cluster or activate scaling on this Mac. More API pods do not make a single local LLM faster: inference capacity, connection budgets and CPU/GPU supply remain separate constraints.

MongoDB is the preferred storage adapter when `MONGODB_URI` is configured. The safe local setup and import path, indexes, transaction requirements and compression format are documented in [docs/mongodb.md](docs/mongodb.md).

A fresh plan remains local on `/plan/new` until the first message is submitted. It does not create an empty database conversation on page load or New Plan clicks. Legacy untouched placeholders are omitted from lists, while authored drafts and renamed plans remain accessible.

Deleting a plan requires its owner and current revision. The plan and its messages, audit events, private examples and idempotency keys are deleted in one database transaction. Login sessions and other plans are unaffected. A stale deletion returns 409; another account receives 404.

Date commands now resolve before inference. Cross-day additions commit source/destination revisions and a request-result mapping atomically, then the UI opens the returned dated plan. Accepted single-task corrections can personalize titles without copying times/durations. Full examples, constraints and local-model setup: [docs/language-behavior.md](docs/language-behavior.md).
