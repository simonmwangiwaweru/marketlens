import "dotenv/config";
import path from "node:path";
import { fileURLToPath } from "node:url";
import express from "express";
import type { NextFunction, Request, Response } from "express";
import {
  getLatestEvalResult,
  isEvalRunning,
  startEvalRun,
} from "./eval/runner.ts";
import { FALLBACK_MODEL, PRIMARY_MODEL } from "./lib/gemini.ts";
import { logger } from "./lib/logger.ts";
import {
  getPersistenceBackendInfo,
  getRunRecord,
  listRunRecords,
} from "./lib/runStore.ts";
import { runMarketAnalysis } from "./orchestrator.ts";
import { JSON_SCHEMAS, MarketAnalysisInputSchema } from "./schemas/index.ts";
import type { AgentTrace, ResearchPlan } from "./schemas/index.ts";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, "..");

function writeSseEvent(res: Response, event: string, data: unknown) {
  if (res.writableEnded) return;
  res.write(`event: ${event}\n`);
  res.write(`data: ${JSON.stringify(data)}\n\n`);
}

export async function createApp(options: { skipStatic?: boolean } = {}) {
  const app = express();
  app.use(express.json({ limit: "1mb" }));

  app.get("/api/health", (_req: Request, res: Response) => {
    res.json({
      ok: true,
      status: "ok",
      service: "marketlens",
      stage: 4,
      models: {
        primary: PRIMARY_MODEL,
        fallback: FALLBACK_MODEL,
      },
      persistence: getPersistenceBackendInfo(),
      timestamp: new Date().toISOString(),
    });
  });

  app.get("/api/schemas", (_req: Request, res: Response) => {
    res.json({ schemas: JSON_SCHEMAS });
  });

  app.get("/api/runs", (_req: Request, res: Response) => {
    const runs = listRunRecords().map((r) => ({
      runId: r.runId,
      reportId: r.reportId,
      createdAt: r.createdAt,
      status: r.status,
      input: r.input,
      summary: r.summary,
    }));
    res.json({ ok: true, runs });
  });

  app.get("/api/runs/:id", (req: Request, res: Response) => {
    const rawId = req.params.id;
    const runId = Array.isArray(rawId) ? rawId[0] : rawId;
    if (!runId || !/^run_[a-zA-Z0-9-]+$/.test(runId)) {
      res.status(400).json({
        ok: false,
        error: {
          code: "INVALID_RUN_ID",
          message: "Run ID must match run_<id> format.",
        },
      });
      return;
    }

    const record = getRunRecord(runId);
    if (!record) {
      res.status(404).json({
        ok: false,
        error: {
          code: "RUN_NOT_FOUND",
          message: `No run found for id "${runId}".`,
        },
      });
      return;
    }

    res.json(record);
  });

  app.post("/api/eval/run", (req: Request, res: Response) => {
    const resume = Boolean(req.body?.resume);
    const { started, evalResult } = startEvalRun({ resume });
    res.status(started ? 202 : 200).json({
      ok: true,
      started,
      running: isEvalRunning(),
      eval: evalResult,
    });
  });

  app.get("/api/eval/latest", (_req: Request, res: Response) => {
    const latest = getLatestEvalResult();
    res.json({
      ok: true,
      running: isEvalRunning(),
      eval: latest,
    });
  });

  const handlePlanJson = async (req: Request, res: Response, next: NextFunction) => {
    try {
      const parsed = MarketAnalysisInputSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({
          ok: false,
          error: {
            code: "INVALID_REQUEST",
            message: parsed.error.issues
              .map((i) => `${i.path.join(".") || "input"}: ${i.message}`)
              .join("; "),
          },
        });
        return;
      }

      const result = await runMarketAnalysis(parsed.data);
      res.status(200).json(result);
    } catch (err) {
      next(err);
    }
  };

  const handlePlanStream = async (req: Request, res: Response) => {
    const parsed = MarketAnalysisInputSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({
        ok: false,
        error: {
          code: "INVALID_REQUEST",
          message: parsed.error.issues
            .map((i) => `${i.path.join(".") || "input"}: ${i.message}`)
            .join("; "),
        },
      });
      return;
    }

    res.setHeader("Content-Type", "text/event-stream");
    res.setHeader("Cache-Control", "no-cache, no-transform");
    res.setHeader("Connection", "keep-alive");
    res.setHeader("X-Accel-Buffering", "no");
    res.flushHeaders?.();

    let clientClosed = false;
    const keepalive = setInterval(() => {
      if (!clientClosed && !res.writableEnded) {
        res.write(": keepalive\n\n");
      }
    }, 10000);

    res.on("close", () => {
      if (!res.writableEnded) {
        clientClosed = true;
      }
      clearInterval(keepalive);
    });

    try {
      const result = await runMarketAnalysis(parsed.data, {
        onTrace: (trace: AgentTrace) => {
          if (!clientClosed) {
            writeSseEvent(res, "trace", trace);
          }
        },
        onPlan: (plan: ResearchPlan) => {
          if (!clientClosed) {
            writeSseEvent(res, "plan", plan);
          }
        },
      });

      clearInterval(keepalive);
      if (!clientClosed) {
        writeSseEvent(res, "result", result);
        res.end();
      }
    } catch (error) {
      clearInterval(keepalive);
      logger.error("server", "Unhandled SSE stream failure", {
        error: error instanceof Error ? error.message : String(error),
      });
      if (!clientClosed) {
        writeSseEvent(res, "error", {
          code: "STREAM_ERROR",
          message:
            error instanceof Error ? error.message : "Unexpected server error",
        });
        res.end();
      }
    }
  };

  app.post("/api/plan", handlePlanJson);
  app.post("/api/analyze", handlePlanJson);
  app.post("/api/plan/stream", handlePlanStream);
  app.post("/api/analyze/stream", handlePlanStream);

  if (!options.skipStatic && !process.env.VERCEL) {
    if (process.env.NODE_ENV !== "production") {
      const { createServer: createViteServer } = await import("vite");
      const vite = await createViteServer({
        root: ROOT_DIR,
        server: { middlewareMode: true },
        appType: "spa",
      });
      app.use(vite.middlewares);
    } else {
      const distDir = path.join(ROOT_DIR, "dist");
      app.use(express.static(distDir));
      app.get("*", (_req: Request, res: Response) => {
        res.sendFile(path.join(distDir, "index.html"));
      });
    }
  }

  // Global Express error handler
  app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
    const message =
      err instanceof Error ? err.message : "Unexpected internal server error.";
    logger.error("server", "Unhandled Express middleware error", {
      error: message,
    });
    if (res.headersSent) return;
    res.status(500).json({
      ok: false,
      error: {
        code: "INTERNAL_SERVER_ERROR",
        message,
      },
    });
  });

  return app;
}

export async function startServer() {
  process.on("unhandledRejection", (reason) => {
    logger.error("process", "Unhandled Promise Rejection prevented crash", {
      reason: reason instanceof Error ? reason.message : String(reason),
    });
  });

  process.on("uncaughtException", (err) => {
    logger.error("process", "Uncaught Exception logged", {
      error: err.message,
      stack: err.stack,
    });
  });

  const port = Number(process.env.PORT ?? 3000);
  const app = await createApp();

  app.listen(port, "0.0.0.0", () => {
    logger.info("server", "MarketLens server listening", {
      port,
      env: process.env.NODE_ENV ?? "development",
      primaryModel: PRIMARY_MODEL,
      fallbackModel: FALLBACK_MODEL,
    });
  });
}

if (process.argv[1] && path.resolve(process.argv[1]) === __filename) {
  startServer().catch((err) => {
    logger.error("server", "Failed to start MarketLens server", {
      error: err instanceof Error ? err.message : String(err),
    });
    process.exit(1);
  });
}
