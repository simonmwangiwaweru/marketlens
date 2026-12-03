# MarketLens

MarketLens is a multi-agent export-market intelligence system that produces source-verified export market analysis reports for small businesses.

## Architecture

- **Frontend**: React + Vite + TypeScript + Tailwind CSS (`/src`)
- **Backend**: Node.js + Express (`/server`)
  - `/server/agents` — `planner.ts`, `demandAgent.ts`, `competitorAgent.ts`, `requirementsAgent.ts`, `buyerAgent.ts`, `verifierAgent.ts`, `reportWriterAgent.ts`
  - `/server/prompts` — prompt templates per agent
  - `/server/schemas` — shared Zod schemas & TypeScript contracts
  - `/server/lib` — centralized Gemini client (`gemini.ts`), request queue, retry with exponential backoff, SSRF-hardened web page fetcher (`fetchPage.ts`), persistent run store (`runStore.ts`), sanitization, and logger
  - `/server/eval` — 10-pair Kenyan export evaluation dataset (`pairs.json`) and sequential resumable evaluation harness (`runner.ts`)

## Environment Variables

Configure secrets in **Settings > Secrets** (never in client code or `VITE_*` variables):

| Variable | Default | Description |
| :--- | :--- | :--- |
| `GEMINI_API_KEY` | *(required)* | Server-side Gemini API key used by `@google/genai` inside `server/lib/gemini.ts`. |
| `APP_URL` | *(injected)* | Public URL where the applet is hosted. |
| `PORT` | `3000` | Port for the Express + Vite server. |
| `GEMINI_PRIMARY_MODEL` | `gemini-4-hydrogen` | Primary Gemini model alias used across agents. |
| `GEMINI_FALLBACK_MODEL` | `gemini-3.1-flash-lite` | Automatic fallback model when the primary model fails repeatedly. |
| `GEMINI_QUEUE_CONCURRENCY` | `2` | Maximum concurrent Gemini calls across the shared request queue. |
| `RUN_TIMEOUT_MS` | `300000` | Maximum runtime (5 minutes) for an analysis run before gracefully returning partial verified results. |
| `DATA_DIR` | `data` | Server directory for persistent run history (`runs.json`) and evaluation results (`eval-latest.json`). |
| `EVAL_PAIR_DELAY_MS` | `1500` | Delay in milliseconds between sequential evaluation runs. |
| `FIRESTORE_PROJECT_ID` | *(optional)* | Optional Google Cloud Firestore project ID for mirroring completed runs. |
| `FIRESTORE_ACCESS_TOKEN` | *(optional)* | Optional bearer token for Firestore REST mirroring when `FIRESTORE_PROJECT_ID` is set. |

## API Endpoints

- `GET /api/health` — Service health, persistence backend, and active primary/fallback model names.
- `GET /api/schemas` — Shared JSON schema contracts.
- `POST /api/plan` / `POST /api/plan/stream` — Run the full multi-agent pipeline (JSON or SSE stream).
- `GET /api/runs` — List saved runs from persistent storage.
- `GET /api/runs/:id` — Retrieve a full saved run record.
- `POST /api/eval/run` — Start or resume the sequential 10-pair evaluation harness (with planted-error verification checks).
- `GET /api/eval/latest` — Retrieve the latest evaluation run summary and pair metrics.

## Scripts

- `npm run dev` — Start Express + Vite dev server on port 3000.
- `npm run build` — Build production frontend bundle (`vite build`).
- `npm run lint` — TypeScript check (`tsc --noEmit`).
- `npm run start` — Run server (`tsx server.ts`).
