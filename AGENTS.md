# Agent Efficiency & Self-Updating Documentation Protocol

Start with [docs/INDEX.md](docs/INDEX.md), then the single relevant topic in [CODE_MAP.md](docs/CODE_MAP.md). Read source only in those paths first. Widen a search when evidence is missing or contradictory. Do not repeatedly inventory the repository or read generated output, model weights, caches, private environment files or database contents.

Before editing: state the intended outcome, inspect the current implementation and the relevant test. Preserve unrelated changes. Research current provider documentation when deployment behavior matters.

After editing: update the relevant topic document in the same task. Changed routes update `docs/API.md`; storage changes update `docs/mongodb.md`; deployment/env changes update `deploy/HOSTING.md`; moved files update `docs/CODE_MAP.md`. Record actual validation and unresolved gaps in `docs/engineering/STATUS.md`. Keep one canonical explanation and link to it instead of duplicating it.

Run focused checks first, then the required build/full suite when behavior spans layers. Run `npm run docs:check`. Report failures honestly. Templates/builds are not proof of cloud deployment or provider login. Never write credentials into documentation.

Keep these instructions short; add feature knowledge to the indexed topic document. Updating project documentation does not authorize changing personal agent memory.

Workspace boundary: frontend code/config in `frontend/`, API/storage/workers in `backend/`, browser-safe contracts in `shared/`. Root scripts/tests/deploy/docs coordinate them. `server/data` can remain as private legacy runtime state; do not scan or move it as application source.
