import crypto from "node:crypto";
import { Type } from "@google/genai";
import type { Schema } from "@google/genai";
import {
  GeminiClientError,
  generateStructuredJson,
} from "../lib/gemini.ts";
import { logger } from "../lib/logger.ts";
import { buildPlannerPrompt, PLANNER_SYSTEM_INSTRUCTION } from "../prompts/planner.ts";
import {
  MarketAnalysisInputSchema,
  PlannerModelOutputSchema,
  ResearchPlanSchema,
} from "../schemas/index.ts";
import type {
  AgentError,
  AgentResult,
  AgentTrace,
  MarketAnalysisInput,
  ResearchPlan,
  TokenUsage,
} from "../schemas/index.ts";

export interface AgentContext {
  runId: string;
  onTrace?: (trace: AgentTrace) => void;
}

const PLANNER_RESPONSE_SCHEMA: Schema = {
  type: Type.OBJECT,
  required: ["summary", "tasks"],
  properties: {
    summary: {
      type: Type.STRING,
      description: "2-3 sentence strategic scope of the export research plan.",
    },
    tasks: {
      type: Type.ARRAY,
      description:
        "Exactly 4 research tasks covering demand, competitors, import_requirements, and buyer_segments.",
      items: {
        type: Type.OBJECT,
        required: [
          "id",
          "category",
          "title",
          "objective",
          "questions",
          "targetSources",
          "priority",
        ],
        properties: {
          id: { type: Type.STRING },
          category: {
            type: Type.STRING,
            enum: [
              "demand",
              "competitors",
              "import_requirements",
              "buyer_segments",
            ],
          },
          title: { type: Type.STRING },
          objective: { type: Type.STRING },
          questions: {
            type: Type.ARRAY,
            items: { type: Type.STRING },
          },
          targetSources: {
            type: Type.ARRAY,
            items: { type: Type.STRING },
          },
          priority: {
            type: Type.STRING,
            enum: ["high", "medium"],
          },
        },
      },
    },
  },
};

function mergeTokens(a: TokenUsage | null, b: TokenUsage): TokenUsage {
  if (!a) return b;
  return {
    inputTokens: a.inputTokens + b.inputTokens,
    outputTokens: a.outputTokens + b.outputTokens,
    totalTokens: a.totalTokens + b.totalTokens,
  };
}

function formatZodIssues(issues: { path: PropertyKey[]; message: string }[]): string {
  return issues
    .map((issue) => `${issue.path.map(String).join(".") || "root"}: ${issue.message}`)
    .join("; ");
}

export async function runPlannerAgent(
  rawInput: MarketAnalysisInput,
  context: AgentContext
): Promise<AgentResult<ResearchPlan>> {
  const agentName = "PlannerAgent";
  const traceId = `trace_${crypto.randomUUID()}`;
  const startMs = Date.now();
  const startTime = new Date(startMs).toISOString();

  const inputSummary = `${rawInput.product} | ${rawInput.originCountry} -> ${rawInput.targetMarket} (${rawInput.businessSize})`;

  let trace: AgentTrace = {
    id: traceId,
    runId: context.runId,
    agentName,
    startTime,
    endTime: null,
    durationMs: null,
    inputSummary,
    outputSummary: null,
    tokens: null,
    model: null,
    status: "running",
    attempt: 1,
    error: null,
  };

  const emitTrace = (patch: Partial<AgentTrace>) => {
    trace = { ...trace, ...patch };
    context.onTrace?.(trace);
  };

  emitTrace({ status: "running" });

  const inputParsed = MarketAnalysisInputSchema.safeParse(rawInput);
  if (!inputParsed.success) {
    const message = formatZodIssues(inputParsed.error.issues);
    const endMs = Date.now();
    const error: AgentError = {
      code: "INVALID_INPUT",
      message,
      agentName,
      retryable: false,
      details: inputParsed.error.issues,
    };
    emitTrace({
      status: "failed",
      endTime: new Date(endMs).toISOString(),
      durationMs: endMs - startMs,
      error: message,
    });
    return { ok: false, error, trace };
  }

  const input = inputParsed.data;
  let totalTokens: TokenUsage | null = null;
  let lastModel: string | null = null;
  let validationFeedback: string | undefined;

  // Up to 2 validation attempts: initial attempt + 1 retry on schema validation failure
  for (let validationAttempt = 1; validationAttempt <= 2; validationAttempt++) {
    if (validationAttempt > 1) {
      emitTrace({
        status: "retrying",
        attempt: validationAttempt,
        error: `Validation failed on attempt 1 (${validationFeedback}); retrying once.`,
      });
    }

    try {
      const geminiRes = await generateStructuredJson({
        systemInstruction: PLANNER_SYSTEM_INSTRUCTION,
        prompt: buildPlannerPrompt(input, validationFeedback),
        responseSchema: PLANNER_RESPONSE_SCHEMA,
        onAttempt: ({ model, attempt, isFallback }) => {
          lastModel = model;
          emitTrace({
            model,
            status:
              attempt > 1 || isFallback || validationAttempt > 1
                ? "retrying"
                : "running",
          });
        },
        onRetry: ({ model, attempt, delayMs }) => {
          emitTrace({
            model,
            status: "retrying",
            error: `Transient error on ${model} (call ${attempt}); backing off ${delayMs}ms.`,
          });
        },
      });

      totalTokens = mergeTokens(totalTokens, geminiRes.tokens);
      lastModel = geminiRes.modelUsed;

      let parsedJson: unknown;
      try {
        parsedJson = JSON.parse(geminiRes.text);
      } catch (parseErr) {
        validationFeedback = `Invalid JSON syntax: ${
          parseErr instanceof Error ? parseErr.message : String(parseErr)
        }`;
        logger.warn(agentName, "JSON parse failed", {
          runId: context.runId,
          attempt: validationAttempt,
          error: validationFeedback,
        });
        continue;
      }

      const modelValidation = PlannerModelOutputSchema.safeParse(parsedJson);
      if (!modelValidation.success) {
        validationFeedback = formatZodIssues(modelValidation.error.issues);
        logger.warn(agentName, "Schema validation failed", {
          runId: context.runId,
          attempt: validationAttempt,
          error: validationFeedback,
        });
        continue;
      }

      const candidatePlan: ResearchPlan = {
        planId: `plan_${crypto.randomUUID()}`,
        createdAt: new Date().toISOString(),
        input,
        summary: modelValidation.data.summary,
        tasks: modelValidation.data.tasks,
      };

      const planValidation = ResearchPlanSchema.safeParse(candidatePlan);
      if (!planValidation.success) {
        validationFeedback = formatZodIssues(planValidation.error.issues);
        logger.warn(agentName, "Full ResearchPlan validation failed", {
          runId: context.runId,
          attempt: validationAttempt,
          error: validationFeedback,
        });
        continue;
      }

      const endMs = Date.now();
      const totalQuestions = planValidation.data.tasks.reduce(
        (sum, task) => sum + task.questions.length,
        0
      );
      const outputSummary = `Generated 4 research tasks (${totalQuestions} questions) across demand, competitors, import_requirements, and buyer_segments.${
        geminiRes.fallbackUsed ? ` [Fallback model: ${geminiRes.modelUsed}]` : ""
      }`;

      emitTrace({
        status: "completed",
        endTime: new Date(endMs).toISOString(),
        durationMs: endMs - startMs,
        outputSummary,
        tokens: totalTokens,
        model: lastModel,
        attempt: validationAttempt,
        error: null,
      });

      return {
        ok: true,
        data: planValidation.data,
        trace,
      };
    } catch (err) {
      const endMs = Date.now();
      const agentError: AgentError =
        err instanceof GeminiClientError
          ? {
              code: err.code,
              message: err.message,
              agentName,
              retryable: err.retryable,
            }
          : {
              code: "AGENT_EXECUTION_ERROR",
              message: err instanceof Error ? err.message : String(err),
              agentName,
              retryable: false,
            };

      logger.error(agentName, "Planner agent execution failed", {
        runId: context.runId,
        code: agentError.code,
        message: agentError.message,
      });

      emitTrace({
        status: "failed",
        endTime: new Date(endMs).toISOString(),
        durationMs: endMs - startMs,
        tokens: totalTokens,
        model: lastModel,
        attempt: validationAttempt,
        error: agentError.message,
      });

      return { ok: false, error: agentError, trace };
    }
  }

  // Both validation attempts failed
  const endMs = Date.now();
  const message = `Planner output failed schema validation after retry: ${
    validationFeedback ?? "Unknown validation failure"
  }`;
  const error: AgentError = {
    code: "SCHEMA_VALIDATION_FAILED",
    message,
    agentName,
    retryable: false,
    details: validationFeedback,
  };

  emitTrace({
    status: "failed",
    endTime: new Date(endMs).toISOString(),
    durationMs: endMs - startMs,
    tokens: totalTokens,
    model: lastModel,
    attempt: 2,
    error: message,
  });

  return { ok: false, error, trace };
}
