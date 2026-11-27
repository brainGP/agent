# API Next.js frontend

The visual system uses a zinc palette, a plain API wordmark, a compact navigation rail and a white workspace surface. The auth view is a split screen with a clearly labeled example schedule and one Google action. It has no segmented tab container, fake profile data or promotional headline.

Next.js App Router owns pages and navigation. A persistent root layout keeps the session and workspace mounted across route changes, preserving drafts and microphone state. The UI is composed from React and shadcn-style source components backed by Radix/cmdk. Tailwind styles live next to each component. `styles.css` contains theme tokens, application grid breakpoints and shared motion only.

```text
frontend/src/app/layout.jsx                        HTML language, metadata and persistent workspace
frontend/src/app/page.jsx                          / initial plan selection
frontend/src/app/plan/[id]/page.jsx                /plan/:id planner
frontend/src/app/history/page.jsx                  /history saved plans
frontend/src/app/settings/page.jsx                 /settings account preferences
frontend/src/app/loading.jsx, error.jsx            Route loading and recovery
frontend/src/App.jsx                               Client session gate and workspace context
frontend/src/hooks/use-session.js                  Login session and expiry
frontend/src/hooks/use-planner.js                  Database/draft/voice/planning state and actions
frontend/src/features/auth/use-google-auth         Google script, nonce callback and responsive button
frontend/src/components/layout/                    Workspace header, sidebar composition, command menu
frontend/src/components/planner/                   Planner page, composer and messages
frontend/src/components/schedule.jsx               Timeline, optional durations and task-edit dialog
frontend/src/components/history-page.jsx           Month calendar, hover previews, day agenda and rename dialog
frontend/src/components/settings-page.jsx          Labeled timezone/day-start presets and local model controls
frontend/src/components/ui/                        Reusable shadcn/Radix primitives
```

`Ctrl/⌘ K` opens command search; `Ctrl/⌘ B` toggles the sidebar. Dialogs use Radix focus management and Escape dismissal. Mobile navigation and schedule use separate drawers. Reduced-motion preferences disable transitions and animations. The Google button remains provider-rendered; the app does not fabricate its credential flow.

Task durations remain optional. Editing a task opens a compact dialog, while simple completion and duration changes stay inline. Existing database revisions, request keys, autosaved drafts, account isolation and voice transcription are preserved by the state hooks.

```sh
npm run dev
npm run format:frontend
npm test
```

Frontend tests compile the real client components into an isolated test bundle (esbuild) and load them in JSDOM with a mock Next router and exercise login/sign-up/logout, command filtering, task editing, settings/history routes and mobile drawer behavior with mock network/provider responses. They are interaction checks, not screenshots or proof of live Google login. Real-browser layout and microphone accuracy still need device verification when browser execution is unavailable.

## Runtime

New Google accounts receive a one-time planning preferences dialog for timezone, default day start and breaks. Save persists the chosen values; Skip, closing the dialog or Escape keeps the current defaults and records completion. The shared `PlanningPreferences` form is also used on Settings. Completion is stored in account settings, so reloads and returning sign-ins do not reopen it after dismissal. Existing accounts default to completed; no schema migration or reset of saved preferences is required.

`npm run dev` runs Next with Fast Refresh and watches only backend source for server restarts. `npm start` builds Next and starts `backend/start.js` on port 3000. The custom HTTP server sends `/api/*` and health requests to the existing backend; Next handles pages, RSC navigation, static chunks; the browser recorder in `frontend/src/lib/voice.js` is bundled with client code. Google cookies and audio uploads stay on the same origin. No API proxy or second public port is required.

The Next server generates a fresh CSP nonce for every request. The root layout opts into request-time rendering so hydration scripts receive that nonce; development permits the eval/WebSocket connections needed by Fast Refresh. Credentials remain server-side. Next navigation replaces manual `pushState` routing. Shared layout state is kept across history/settings/plan transitions.

`tests/next.test.js` checks actual production Next responses for deep links, JS/CSS assets, script nonces, 404s, voice assets and API authentication. It uses an isolated database and test-only signed Google credentials. This is HTTP verification, not real-browser or Google-provider verification.

The Docker image copies `.next`, runtime dependencies, the custom server and public assets. It does not use standalone output because Next's standalone server excludes custom server code. Existing PostgreSQL replicas and health probes keep the same interface. Docker and cluster execution remain unverified.

References: [Next App Router](https://nextjs.org/docs/app), [custom server](https://nextjs.org/docs/app/guides/custom-server), [CSP nonces](https://nextjs.org/docs/app/guides/content-security-policy).

## Single frontend source tree

All frontend source lives in `frontend/src/`. `frontend/src/app/` defines Next routes and layouts; sibling components, hooks, features and libraries implement those routes. There is no separate Vite app or nested frontend package. `frontend/src/lib/voice.js` is the shared browser audio module.

`.next/` contains production output, `.next-dev/` contains development caches, and `.build/frontend-fixture.js` is generated only for JSDOM tests. None is a second frontend source tree. The obsolete Vite `dist/` output has been removed. `backend/` contains the API and local inference services, not another UI.

History is a Monday-first 42-cell month calendar. Date arithmetic uses UTC to avoid DST shifting a day. Today uses the account timezone. Hover or keyboard focus previews tasks; selecting a day shows the touch-friendly agenda. Calendar creation passes the selected date to the backend. Sidebar section headings are visually separated from chat titles and date/task metadata.

Development startup tries `PORT` (default 3000), then the next available port. It binds the actual HTTP server before Next compiles, and each dev port uses its own `.next-dev/instances/<port>` cache and lock. Existing dev servers are not killed and their locks are not removed. Production keeps its configured port and fails on a conflict. Google login requires the chosen browser origin (for example `http://localhost:3001`) in Google Console Authorized JavaScript origins.

Dev caches are siblings of `.next`, because a production build cleans its output directory recursively. The old nested `.next/instances` layout could lose `routes-manifest.json` and Turbopack SST files during `npm run build`, `npm start`'s prestart or `npm test`'s pretest. Next configuration now selects the development directory by phase; builds and production startup always use `.next`, even if a dev-port environment variable is inherited. Restart an old dev session once after this change; no database deletion or migration is needed.

The opt-in integration check runs a real production build while the actual watch-mode dev server remains active, verifies that its manifest/cache sentinel survives, and requests settings/history/plan pages afterward. Run this check separately from other tests using production output:

```sh
npm test --ignore-scripts -- tests/dev-build.integration.mjs
```

New blank plans use `/plan/new` and stay in browser state until their first message is sent. Calendar dates are carried in the route query. Existing plans still autosave drafts; a fresh unsent draft is not saved to the database and is lost on reload. Untouched legacy placeholders are hidden from history without deletion; drafts, messages, tasks and custom names keep a plan visible. Sidebar conversations use a compact single-line title without date/task-count subtitles.

Plan rows reveal a three-dot menu on hover or keyboard focus (always available on touch). Rename and destructive delete use shared dialogs. Deleting the current plan returns to a fresh unsaved plan; cancelling leaves it intact. The schedule starts closed. Its header button toggles desktop visibility or the mobile drawer and route changes do not reopen it.

Frontend configuration now lives inside `frontend/`; root `npm run build` delegates to that workspace. Dependencies are declared separately in workspace package manifests with one root lockfile. Shared limits and assistant reply cleanup are in `shared/`, not public static JavaScript files.
