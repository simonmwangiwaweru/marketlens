import { GoogleGenAI, ThinkingLevel } from "@google/genai";
import type { Schema } from "@google/genai";
import type { TokenUsage } from "../schemas/index.ts";
import { logger } from "./logger.ts";
import { RequestQueue } from "./queue.ts";
import {
  extractErrorStatus,
  isNonRetryableAuthOrConfigError,
  isRateLimitError,
  withRetry,
} from "./retry.ts";

export const PRIMARY_MODEL =
  process.env.GEMINI_PRIMARY_MODEL?.trim() || "gemini-3.1-flash-lite";
export const FALLBACK_MODEL =
  process.env.GEMINI_FALLBACK_MODEL?.trim() || "gemini-3.1-flash-lite";

const parsedConcurrency = Number(process.env.GEMINI_QUEUE_CONCURRENCY);
const QUEUE_CONCURRENCY =
  Number.isFinite(parsedConcurrency) && parsedConcurrency >= 1
    ? Math.min(4, Math.floor(parsedConcurrency))
    : 3;

const geminiQueue = new RequestQueue(QUEUE_CONCURRENCY);

let cachedClient: GoogleGenAI | null = null;
let cachedApiKey: string | undefined;
let searchGroundingBlockedUntil = 0;

export function isSearchGroundingTemporarilyBlocked(): boolean {
  return Date.now() < searchGroundingBlockedUntil;
}

export class GeminiClientError extends Error {
  readonly code: string;
  readonly retryable: boolean;

  constructor(code: string, message: string, retryable = false) {
    super(message);
    this.name = "GeminiClientError";
    this.code = code;
    this.retryable = retryable;
  }
}

function getClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey || apiKey === "MY_GEMINI_API_KEY") {
    throw new GeminiClientError(
      "MISSING_API_KEY",
      "GEMINI_API_KEY is not configured. Please add a valid key in Settings > Secrets.",
      false
    );
  }

  if (!cachedClient || cachedApiKey !== apiKey) {
    cachedClient = new GoogleGenAI({
      apiKey,
      httpOptions: {
        headers: {
          "User-Agent": "aistudio-build",
        },
      },
    });
    cachedApiKey = apiKey;
  }

  return cachedClient;
}

export interface GroundingSource {
  url: string;
  title: string;
}

export interface GeminiStructuredRequest {
  systemInstruction: string;
  prompt: string;
  responseSchema: Schema;
  primaryModel?: string;
  fallbackModel?: string;
  thinkingLevel?: ThinkingLevel;
  temperature?: number;
  seed?: number;
  timeoutMs?: number;
  useSearchGrounding?: boolean;
  onAttempt?: (info: { model: string; attempt: number; isFallback: boolean }) => void;
  onRetry?: (info: {
    model: string;
    attempt: number;
    delayMs: number;
    reason: string;
    isFallback: boolean;
  }) => void;
}

export interface GeminiStructuredResponse {
  text: string;
  modelUsed: string;
  fallbackUsed: boolean;
  tokens: TokenUsage;
  groundingSources: GroundingSource[];
}

function extractTokenUsage(usageMetadata?: {
  promptTokenCount?: number;
  candidatesTokenCount?: number;
  totalTokenCount?: number;
}): TokenUsage {
  const inputTokens = usageMetadata?.promptTokenCount ?? 0;
  const outputTokens = usageMetadata?.candidatesTokenCount ?? 0;
  const totalTokens = usageMetadata?.totalTokenCount ?? inputTokens + outputTokens;
  return { inputTokens, outputTokens, totalTokens };
}

function extractGroundingSources(
  groundingChunks?: Array<{ web?: { uri?: string; title?: string } }>
): GroundingSource[] {
  if (!Array.isArray(groundingChunks)) return [];
  const seen = new Set<string>();
  const sources: GroundingSource[] = [];

  for (const chunk of groundingChunks) {
    const uri = chunk?.web?.uri?.trim();
    const title = chunk?.web?.title?.trim();
    if (uri && (uri.startsWith("http://") || uri.startsWith("https://")) && !seen.has(uri)) {
      seen.add(uri);
      sources.push({ url: uri, title: title || uri });
    }
  }

  return sources;
}

function normalizeGeminiError(error: unknown): GeminiClientError {
  if (error instanceof GeminiClientError) return error;

  const rawMsg = error instanceof Error ? error.message : String(error);
  const lower = rawMsg.toLowerCase();

  if (lower.includes("api_key_invalid") || lower.includes("invalid api key")) {
    return new GeminiClientError(
      "API_KEY_INVALID",
      "The configured GEMINI_API_KEY is invalid. Check Settings > Secrets.",
      false
    );
  }
  if (lower.includes("permission_denied")) {
    return new GeminiClientError(
      "PERMISSION_DENIED",
      "Permission denied by Gemini API. Verify your API key permissions in Settings > Secrets.",
      false
    );
  }
  if (isRateLimitError(error)) {
    return new GeminiClientError(
      "RATE_LIMITED",
      "Gemini API rate limit or quota exceeded after retries and model fallback.",
      true
    );
  }
  return new GeminiClientError("GEMINI_UPSTREAM_ERROR", rawMsg, true);
}

function withTimeout<T>(promise: Promise<T>, timeoutMs: number, label: string): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => {
      reject(
        new GeminiClientError(
          "TIMEOUT",
          `${label} timed out after ${timeoutMs}ms.`,
          true
        )
      );
    }, timeoutMs);

    promise
      .then((val) => {
        clearTimeout(timer);
        resolve(val);
      })
      .catch((err) => {
        clearTimeout(timer);
        reject(err);
      });
  });
}

function isUnsupportedStructuredWithToolsError(error: unknown): boolean {
  const status = extractErrorStatus(error);
  if (status !== 400) return false;
  const msg = error instanceof Error ? error.message.toLowerCase() : String(error).toLowerCase();
  return (
    msg.includes("responseschema") ||
    msg.includes("responsemimetype") ||
    msg.includes("controlled generation") ||
    msg.includes("search") ||
    msg.includes("tools")
  );
}

async function invokeModel(
  client: GoogleGenAI,
  model: string,
  req: GeminiStructuredRequest,
  isFallback: boolean
): Promise<GeminiStructuredResponse> {
  const isGemini4 = model.startsWith("gemini-4-");
  const timeoutMs = req.timeoutMs ?? (req.useSearchGrounding ? 55000 : 45000);
  const thinkingLevel = req.thinkingLevel ?? ThinkingLevel.LOW;

  const callGenerate = async (includeSchemaConfig: boolean) => {
    return withTimeout(
      client.models.generateContent({
        model,
        contents: req.prompt,
        config: {
          systemInstruction: req.systemInstruction,
          ...(req.useSearchGrounding ? { tools: [{ googleSearch: {} }] } : {}),
          ...(includeSchemaConfig
            ? {
                responseMimeType: "application/json",
                responseSchema: req.responseSchema,
              }
            : {}),
          ...(req.seed !== undefined ? { seed: req.seed } : {}),
          ...(!isGemini4 && req.temperature !== undefined
            ? { temperature: req.temperature }
            : {}),
          ...(isGemini4 ? { thinkingConfig: { thinkingLevel } } : {}),
        },
      }),
      timeoutMs,
      `Model ${model}`
    );
  };

  return withRetry(
    async (attempt) => {
      req.onAttempt?.({ model, attempt, isFallback });
      logger.debug("gemini", "Invoking model", {
        model,
        attempt,
        isFallback,
        useSearchGrounding: Boolean(req.useSearchGrounding),
        queueStats: geminiQueue.getStats(),
      });

      let response;
      try {
        response = await callGenerate(true);
      } catch (err) {
        if (req.useSearchGrounding && isRateLimitError(err)) {
          searchGroundingBlockedUntil = Date.now() + 90_000;
          throw new GeminiClientError(
            "SEARCH_GROUNDING_RATE_LIMITED",
            "Google Search grounding quota reached; using live server web search instead.",
            false
          );
        }
        if (req.useSearchGrounding && isUnsupportedStructuredWithToolsError(err)) {
          logger.warn("gemini", "Model rejected structured schema with search tool; retrying without responseSchema", {
            model,
          });
          response = await callGenerate(false);
        } else {
          throw err;
        }
      }

      const text = (response.text ?? "").trim();
      if (!text) {
        throw new GeminiClientError(
          "EMPTY_RESPONSE",
          `Model ${model} returned an empty response.`,
          true
        );
      }

      const groundingChunks = response.candidates?.[0]?.groundingMetadata?.groundingChunks as
        | Array<{ web?: { uri?: string; title?: string } }>
        | undefined;

      return {
        text,
        modelUsed: model,
        fallbackUsed: isFallback,
        tokens: extractTokenUsage(response.usageMetadata),
        groundingSources: extractGroundingSources(groundingChunks),
      };
    },
    {
      maxRetries: 1,
      baseDelayMs: 900,
      onRetry: (attempt, delayMs, error) => {
        const reason = error instanceof Error ? error.message : String(error);
        logger.warn("gemini", "Retrying Gemini request", {
          model,
          attempt,
          delayMs,
          error: reason,
        });
        req.onRetry?.({ model, attempt, delayMs, reason, isFallback });
      },
    }
  );
}

export async function generateStructuredJson(
  req: GeminiStructuredRequest
): Promise<GeminiStructuredResponse> {
  const client = getClient();
  const primaryModel = req.primaryModel ?? PRIMARY_MODEL;
  const fallbackModel = req.fallbackModel ?? FALLBACK_MODEL;

  if (req.useSearchGrounding && isSearchGroundingTemporarilyBlocked()) {
    throw new GeminiClientError(
      "SEARCH_GROUNDING_RATE_LIMITED",
      "Google Search grounding is in cooldown; using live server web search instead.",
      false
    );
  }

  return geminiQueue.enqueue(async () => {
    try {
      return await invokeModel(client, primaryModel, req, false);
    } catch (primaryError) {
      if (
        primaryError instanceof GeminiClientError &&
        primaryError.code === "SEARCH_GROUNDING_RATE_LIMITED"
      ) {
        throw primaryError;
      }
      if (isNonRetryableAuthOrConfigError(primaryError) && !isRateLimitError(primaryError)) {
        const msg =
          primaryError instanceof Error ? primaryError.message.toLowerCase() : "";
        if (
          msg.includes("api_key_invalid") ||
          msg.includes("permission_denied") ||
          msg.includes("invalid api key")
        ) {
          throw normalizeGeminiError(primaryError);
        }
      }

      logger.warn("gemini", "Primary model failed repeatedly, falling back", {
        primaryModel,
        fallbackModel,
        reason:
          primaryError instanceof Error
            ? primaryError.message
            : String(primaryError),
      });

      try {
        return await invokeModel(client, fallbackModel, req, true);
      } catch (fallbackError) {
        throw normalizeGeminiError(fallbackError);
      }
    }
  });
}

export function extractJsonFromText(rawText: string): string {
  const trimmed = rawText.trim();
  const fenceMatch = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fenceMatch && fenceMatch[1]) {
    return fenceMatch[1].trim();
  }
  const firstBrace = trimmed.indexOf("{");
  const lastBrace = trimmed.lastIndexOf("}");
  if (firstBrace !== -1 && lastBrace > firstBrace) {
    return trimmed.slice(firstBrace, lastBrace + 1);
  }
  return trimmed;
}
