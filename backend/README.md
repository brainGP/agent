# Backend

HTTP routes, Google authentication, MongoDB/SQL repositories, planning/LLM services, authored vocabulary, voice worker and inference gateway live here. [API contract](../docs/API.md), [storage guide](../docs/mongodb.md), [code map](../docs/CODE_MAP.md).

From the root, `npm run dev` runs the integrated application and `npm run db:check` checks storage. `npm start --workspace backend` starts only the API; configure shared MongoDB and API_PROXY_TOKEN first. Combined production startup remains `npm start` at the root. Environment values stay in the root `.env` during local development.

`paths.js` resolves workspace/root entrypoints and preserves existing local state: pre-migration `server/data` contains only legacy private databases/models and is used when present. New checkouts store local state under `backend/data`. Do not move a live MongoDB data directory. No old database, model or private env file was deleted or rewritten by the folder migration.
