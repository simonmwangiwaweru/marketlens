import type {
  AgentTrace,
  MarketAnalysisInput,
  OrchestratorResult,
  ResearchPlan,
} from "../types/marketlens";

interface StreamCallbacks {
  onTrace: (trace: AgentTrace) => void;
  onPlan?: (plan: ResearchPlan) => void;
  signal?: AbortSignal;
}

export class ApiStreamError extends Error {
  readonly code: string;
  readonly isRateLimit: boolean;

  constructor(message: string, code = "STREAM_ERROR", isRateLimit = false) {
    super(message);
    this.name = "ApiStreamError";
    this.code = code;
    this.isRateLimit = isRateLimit;
  }
}

export async function streamMarketPlan(
  input: MarketAnalysisInput,
  callbacks: StreamCallbacks
): Promise<OrchestratorResult> {
  const response = await fetch("/api/plan/stream", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
    },
    body: JSON.stringify(input),
    signal: callbacks.signal,
  });

  if (!response.ok) {
    let message = `Request failed with status ${response.status}`;
    let code = `HTTP_${response.status}`;
    try {
      const errBody = await response.json();
      if (errBody?.error?.message) {
        message = errBody.error.message;
      }
      if (errBody?.error?.code) {
        code = errBody.error.code;
      }
    } catch {
      // keep fallback message
    }
    throw new ApiStreamError(
      message,
      code,
      response.status === 429 || code === "RATE_LIMITED"
    );
  }

  if (!response.body) {
    throw new ApiStreamError("Streaming response body is unavailable.");
  }

  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  let finalResult: OrchestratorResult | null = null;

  const processFrame = (frame: string) => {
    const lines = frame.split(/\r?\n/);
    let eventName = "message";
    const dataLines: string[] = [];

    for (const line of lines) {
      if (line.startsWith("event:")) {
        eventName = line.slice(6).trim();
      } else if (line.startsWith("data:")) {
        dataLines.push(line.slice(5).trim());
      }
    }

    if (dataLines.length === 0) return;
    const rawData = dataLines.join("\n");

    if (eventName === "trace") {
      const trace = JSON.parse(rawData) as AgentTrace;
      callbacks.onTrace(trace);
    } else if (eventName === "plan") {
      const plan = JSON.parse(rawData) as ResearchPlan;
      callbacks.onPlan?.(plan);
    } else if (eventName === "result") {
      finalResult = JSON.parse(rawData) as OrchestratorResult;
    } else if (eventName === "error") {
      const errPayload = JSON.parse(rawData) as {
        code?: string;
        message?: string;
      };
      const code = errPayload.code || "STREAM_ERROR";
      const msg = errPayload.message || "Agent pipeline failed.";
      throw new ApiStreamError(
        msg,
        code,
        code === "RATE_LIMITED" ||
          msg.toLowerCase().includes("rate limit") ||
          msg.toLowerCase().includes("429")
      );
    }
  };

  while (true) {
    const { value, done } = await reader.read();
    if (done) break;

    buffer += decoder.decode(value, { stream: true });
    const frames = buffer.split(/\r?\n\r?\n/);
    buffer = frames.pop() ?? "";

    for (const frame of frames) {
      if (frame.trim()) {
        processFrame(frame);
      }
    }
  }

  if (buffer.trim()) {
    processFrame(buffer);
  }

  if (!finalResult) {
    throw new ApiStreamError(
      "Stream ended without returning a final analysis result."
    );
  }

  return finalResult;
}
