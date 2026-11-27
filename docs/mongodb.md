# MongoDB storage and migration

The native MongoDB repository uses the same account, nonce, session, revision and idempotency rules as the original app. MongoDB must be a replica set (Atlas or a self-hosted replica set). A standalone server is rejected at startup rather than losing atomicity.

## Local switch from SQLite

Stop the app first so no new SQLite writes occur while the snapshot is copied. Then run in your terminal:

```sh
npm run setup:mongodb -- --migrate
npm run dev
```

The setup command downloads MongoDB 8.0.17 once into `.cache/mongodb`, starts a loopback-only single-node replica set on port 27017 with persistent files in `backend/data/mongodb`, and runs the importer. `--fork` keeps the database running after setup exits. The app does not automatically delete or reset it. Running setup without `--migrate` only starts/checks the service.

The importer holds a read-only SQLite snapshot, copies all nine data collections in a Mongo transaction, and verifies per-collection counts before commit. It preserves IDs, user ownership, hashed sessions/nonces, ordered messages/events, drafts, revisions, settings, examples and request keys. The destination must be empty. If it is populated or any copy fails, the transaction rolls back; no existing records are replaced. The SQLite source is never deleted. Only a successful `--migrate` run updates the Mongo selection in `.env`; existing Google credentials remain intact.

`setup:mongodb -- --migrate` is a one-time switch, not a command to rerun at every startup. After a reboot, use `npm run setup:mongodb` and `npm run dev`. For a new app with no source SQLite file, run setup without migration, then add the local URL to `.env`:

```dotenv
MONGODB_URI=mongodb://127.0.0.1:27017/api_planner?replicaSet=rs0
```

To stop the local database cleanly, use your local Mongo administration client with an admin `shutdown` command. Do not delete database files while the server is running.

## Existing MongoDB / Atlas

Set a private `MONGO_URL` or `MONGODB_URI` in `.env` (spacing around `=` is supported). Do not configure conflicting values. Run `npm run db:check` to verify connectivity without printing the URL. Its database name is used unless `MONGODB_DB` overrides it. `npm run migrate:mongodb` imports to an empty destination from `DB_PATH` (default `backend/data/planner.sqlite`). Stop the SQLite writer before importing. Back up and verify a real login/export before retiring the SQLite source. PostgreSQL-to-MongoDB import is not implemented; the preserved PostgreSQL adapter is still usable.

Without `MONGODB_URI`, the previous SQLite or PostgreSQL adapter remains selected. A failed Mongo connection never falls back silently to an empty SQLite database. `REQUIRE_SHARED_DB=1` accepts MongoDB or PostgreSQL and refuses SQLite.

## Storage balance

- Users, settings, conversation date/owner/revision and active tasks remain native, queryable BSON.
- Messages and events are separate ordered documents; conversation history does not grow inside one unbounded embedded array.
- Larger message bodies, event payloads and learning snapshots use lossless Brotli at quality 4 only when the result saves at least 15% after overhead. Small records remain uncompressed. Original raw messages and every audit field survive export.
- Mongo collections use deployment storage defaults. Local setup and Compose configure WiredTiger zstd compression; Atlas controls its own storage engine. Existing collections are not rewritten at startup. Driver connections negotiate zlib wire compression.
- Owner/date, owner/recent, stream-order and accepted-example indexes serve app lookups. Sessions and login challenges have TTL indexes plus explicit expiry checks, so delayed TTL cleanup never permits an expired login.
- `/api/export` remains JSON. `/api/export?format=gzip` downloads the same dataset as a `.json.gz` file; the account menu uses the compressed download.
- Corrections, rejected examples and model/fallback provenance stay in the history. Only this user's accepted examples enter retrieval. Raw microphone audio is temporary; submitted transcripts are stored. No model-weight training is implied.

Compression trades some CPU for disk/network space; no storage reduction percentage is claimed for your actual dataset.

## Deployment and verification

Compose now provides a private MongoDB replica set and a persistent named volume; it does not publish MongoDB to the host. This single-node development database has no production availability or authentication guarantees. For production, configure a private authenticated replica set/Atlas and use `deploy/secrets.example.yaml`; the API HPA needs a shared database but does not create one. The old PostgreSQL volume is not automatically migrated or removed by Compose.

Real MongoDB replica-set tests cover shared sessions, replay protection, concurrent updates, account isolation, settings, drafts, lossless compression, gzip export and SQLite migration including refusal to overwrite. Container, Atlas, backup/restore and live autoscaling still need environment-specific verification.

In this managed environment the persistent local service bind was blocked (`Operation not permitted` on 127.0.0.1:27017). Integration tests ran against isolated temporary replica sets. The live `.env` was left on SQLite; run the local switch command above in your terminal to activate MongoDB.

References: [MongoDB transactions](https://www.mongodb.com/docs/drivers/node/current/crud/transactions/), [WiredTiger compression](https://www.mongodb.com/docs/manual/core/wiredtiger/).

## Atlas cannot find a primary

For Atlas `mongodb+srv://` URLs, copy the **Drivers** connection string from Atlas. Do not append the local setup's `replicaSet=rs0` option. SRV/TXT discovery supplies the Atlas deployment's own set name. A wrong set name can produce `ReplicaSetNoPrimary` with an empty server list after discovered members are rejected. Preserve any replica-set option actually provided by Atlas; do not replace it with an invented value.

Run `npm run db:check` after updating `.env`. It verifies connection and the same collection/index initialization as startup. Connection failures now print a credential-free diagnostic for wrong local overrides, DNS, denied network access, authentication or primary discovery. Dev watches `.env` so saving configuration restarts the backend. The SQLite experimental warning is no longer emitted when using MongoDB.

If DNS or server selection still fails, check [Atlas connection troubleshooting](https://www.mongodb.com/docs/atlas/troubleshoot-connection/), including the current IP access list, cluster availability and DNS. A managed-shell network denial does not establish whether the connection works from the user's terminal.

Collection/index setup errors now include a sanitized operation and MongoDB numeric error code. Authentication/permission failures, duplicate records and index-option conflicts are reported distinctly. Collection creation no longer forces storage-engine options on managed deployments. Initialization does not drop indexes or delete existing data to resolve errors.

## Storage/query audit (2026-11-27)

Canonical definitions: `backend/storage/schema.js`, codec: `backend/storage/codec.js`, queries: `backend/repositories/mongo.js`.

| Query | Index |
| --- | --- |
| Account history newest first | owner, created_at descending, id descending |
| Account/date lookup newest first | owner, date, created_at descending, id descending |
| Ordered message/event stream | conversation_id, position (unique) |
| Feedback only, in stream order | conversation_id, kind, position |
| Accepted examples | owner, accepted, created_at descending |
| Example rejection/update | owner, conversation_id, message_id |
| Cascading example deletion | conversation_id |
| Replay prevention | conversation_id, request_key (unique) |
| Delete redirected replay results | result_conversation_id |
| Session/challenge expiry | expires_at TTL; application also checks expiry immediately |

New indexes are added idempotently; existing old prefix indexes are not automatically dropped. Measure usage before any manual cleanup. Query projections now read only feedback payload/position. Date and feedback integration tests explain the intended indexes and verify no blocking sort. Actual production selectivity/cost still requires Atlas explain/profiler evidence. [MongoDB compound index sorting](https://www.mongodb.com/docs/manual/tutorial/sort-results-with-indexes/) explains the equality-prefix/sort relationship.

Messages, event payloads, learning tasks, learning input text and drafts use lossless Brotli JSON packing at quality 4 only above 1 KiB and when it saves at least 15% including envelope allowance. The `br-json-v1` envelope stores BSON Binary. Values above the 16 MiB decoder ceiling are left unpacked; HTTP inputs are much smaller. Dates, ownership, task metadata and other indexed fields remain queryable. New draft writes also store `hasDraft`; list responses omit draft bytes, and legacy raw drafts remain supported. Whitespace-only/empty plans stay hidden. Existing raw fields are read as-is; no background rewrite, truncation or deletion is performed.

Driver wire compression uses zlib; local mongod storage is zstd. Atlas chooses storage settings. Do not force collection engine options on managed deployments. No audio blobs are saved. Compression is not encryption; database access control and backups remain necessary. Gzip export is reversible, but complete history is still assembled in memory. Client-side search needs complete account metadata until pagination and server search are introduced together.

Connection defaults: pool size 5, selection timeout 8s, queue wait 5s, idle cleanup 60s. Mongo transactions use majority writes, snapshot reads, primary read preference and bounded duplicate-key retry. Keep a single Mongo client per process; calculate total pool size across all app replicas.

## Workspace migration

Source moved from `server/` to `backend/`. Private local state was intentionally preserved at the existing `server/data` path. `backend/paths.js`, local Mongo setup, migration scripts and Python model settings support that location; new checkouts without it use `backend/data`. Do not relocate running database files. Production continues to use the configured shared MongoDB URI.
