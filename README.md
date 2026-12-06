# MarketLens

MarketLens is a source-verified export-market intelligence system built for small businesses and agricultural exporters. Instead of generating unverified AI summaries, every market claim is audited against the fetched public source page before entering the final brief or PDF export.

## How the Pipeline Works

1. **Product & Corridor Eligibility Screening (`/server/agents/inputGuard.ts`)**  
   Validates incoming briefs before any search begins—politely refusing illegal, prohibited, non-viable, or gibberish entries instead of generating misleading country filler.
2. **Research Planning (`/server/agents/planner.ts`)**  
   Translates the product, origin country, destination market, and business size into a structured 4-pillar research plan covering **Demand**, **Competitors**, **Import Requirements**, and **Buyer Segments**.
3. **Parallel Grounded Research (`/server/lib/researchRunner.ts`, `/server/lib/webSearch.ts`)**  
   Runs four specialized research agents concurrently (`demandAgent.ts`, `competitorAgent.ts`, `requirementsAgent.ts`, `buyerAgent.ts`) using Gemini Search grounding with automatic fallback to live public source retrieval (`trade.gov`, news feeds, and reference portals) if search-grounding quota is rate-limited.
4. **Source-Page Verification (`/server/agents/verifierAgent.ts`, `/server/lib/fetchPage.ts`)**  
   Fetches each cited URL server-side (with SSRF protections), checks quotes and numeric figures against the actual page content, separates official government/customs portals from industry and news media, and drops unsupported claims.
5. **Strictly Cited Report Synthesis & PDF Export (`/server/agents/reportWriterAgent.ts`, `/src/lib/exportReport.ts`)**  
   Assembles an executive summary, opportunities, risks, suggested next steps (only citing verified claim IDs), and an explicit *What We Could Not Find* gap list, exportable as a formatted PDF brief.

## Architecture

- **Frontend (`/src`)**: React 19 + Vite + TypeScript + Tailwind CSS + `motion` + Three.js (`InteractiveGlobe3D`) + `jspdf` client-side PDF export.
- **Backend (`/server` & `/api/index.ts`)**: Node.js + Express with SSE streaming (`/api/plan/stream`), shared request concurrency queue (`queue.ts`), exponential backoff retry (`retry.ts`), SSRF-hardened page fetcher (`fetchPage.ts`), output sanitization (`sanitize.ts`), and Vercel serverless entrypoint (`/api/index.ts`, `vercel.json`).
  - `/server/agents` — `inputGuard.ts`, `planner.ts`, `demandAgent.ts`, `competitorAgent.ts`, `requirementsAgent.ts`, `buyerAgent.ts`, `verifierAgent.ts`, `reportWriterAgent.ts`
  - `/server/prompts` — prompt templates per agent
  - `/server/schemas` — shared Zod schemas & TypeScript contracts
  - `/server/lib` — `gemini.ts`, `webSearch.ts`, `researchRunner.ts`, `fetchPage.ts`, `queue.ts`, `retry.ts`, `runStore.ts`, `sanitize.ts`, `logger.ts`
  - `/server/eval` — 10-corridor evaluation dataset (`pairs.json`) and planted-error verification harness (`runner.ts`)

## Environment Variables

Configure secrets in **Settings > Secrets** (local/AI Studio) or **Project Settings > Environment Variables** (Vercel). Never expose keys in client `VITE_*` variables:

| Variable | Default | Description |
| :--- | :--- | :--- |
| `GEMINI_API_KEY` | *(required)* | Server-side Gemini API key used by `@google/genai` inside `server/lib/gemini.ts`. |
| `APP_URL` | *(injected)* | Public URL where the app is hosted. |
| `PORT` | `3000` | Port for the Express + Vite server. |
| `GEMINI_PRIMARY_MODEL` | `gemini-3.1-flash-lite` | Primary Gemini model alias used across agents. |
| `GEMINI_FALLBACK_MODEL` | `gemini-3.1-flash-lite` | Automatic fallback model when the primary model fails repeatedly. |
| `GEMINI_QUEUE_CONCURRENCY` | `3` | Maximum concurrent Gemini calls across the shared request queue (capped at `4`). |
| `RUN_TIMEOUT_MS` | `300000` | Maximum runtime (5 minutes) for an analysis run before gracefully returning partial verified results. |
| `DATA_DIR` | `data` (or `/tmp/marketlens-data` on Vercel) | Directory for run history (`runs.json`) and evaluation results (`eval-latest.json`). |
| `EVAL_PAIR_DELAY_MS` | `1500` | Delay in milliseconds between sequential evaluation runs. |
| `FIRESTORE_PROJECT_ID` | *(optional)* | Optional Google Cloud Firestore project ID for durable run persistence across serverless restarts. |
| `FIRESTORE_ACCESS_TOKEN` | *(optional)* | Optional bearer token for Firestore REST persistence when `FIRESTORE_PROJECT_ID` is set. |

## API Endpoints

- `GET /api/health` — Service health, persistence backend, and active primary/fallback model names.
- `GET /api/schemas` — Shared JSON schema contracts.
- `POST /api/plan` / `POST /api/plan/stream` — Run the full multi-agent pipeline (JSON or live SSE stream).
- `GET /api/runs` — List saved runs from persistent storage.
- `GET /api/runs/:id` — Retrieve a full saved run record.
- `POST /api/eval/run` — Start or resume the sequential 10-pair evaluation harness (with planted-error verification checks).
- `GET /api/eval/latest` — Retrieve the latest evaluation run summary and pair metrics.

## Scripts

- `npm run dev` — Start Express + Vite dev server on port 3000.
- `npm run build` — Build production frontend bundle (`vite build`).
- `npm run lint` — TypeScript check (`tsc --noEmit`).
- `npm run start` — Run server (`tsx server.ts`).

## Vercel Deployment Notes

- `vercel.json` routes `/api/*` to `/api/index.ts` (including `server/**` files with `maxDuration: 60`) and serves the built SPA from `dist`.
- Set `GEMINI_API_KEY` in your Vercel Project Environment Variables before deploying.
- Without Firestore env vars configured, Vercel serverless instances store run history in `/tmp/marketlens-data`, which is ephemeral across cold starts.
