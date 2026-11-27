# Frontend

Next.js App Router, React, shadcn/Radix components and the browser voice recorder live here. Configuration (`next.config.mjs`, `jsconfig.json`, `components.json`, `postcss.config.mjs`, `vercel.json`) belongs to this workspace.

From the repository root: `npm install`, `npm run dev`, `npm run build`. `npm run dev --workspace frontend` also starts the integrated development app. `npm start --workspace frontend` serves a previously built Next app. Same-origin route handlers reuse the backend or proxy to BACKEND_URL when split hosting is configured.

Use [code map](../docs/CODE_MAP.md), [frontend guide](../docs/frontend.md), and [hosting guide](../deploy/HOSTING.md). Run shadcn tooling from this folder so it finds `components.json`. Keep server secrets out of client components.
