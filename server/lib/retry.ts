export interface RetryOptions {
  maxRetries?: number;
  baseDelayMs?: number;
  maxDelayMs?: number;
  shouldRetry?: (error: unknown) => boolean;
  onRetry?: (attempt: number, delayMs: number, error: unknown) => void;
}

export function extractErrorStatus(error: unknown): number | undefined {
  if (!error || typeof error !== "object") return undefined;
  const err = error as Record<string, unknown>;
  if (typeof err.status === "number") return err.status;
  if (typeof err.statusCode === "number") return err.statusCode;
  if (err.cause && typeof err.cause === "object") {
    const cause = err.cause as Record<string, unknown>;
    if (typeof cause.status === "number") return cause.status;
  }
  return undefined;
}

export function isRateLimitError(error: unknown): boolean {
  const status = extractErrorStatus(error);
  if (status === 429) return true;
  const msg = error instanceof Error ? error.message.toLowerCase() : String(error).toLowerCase();
  return (
    msg.includes("429") ||
    msg.includes("resource_exhausted") ||
    msg.includes("rate limit") ||
    msg.includes("quota")
  );
}

export function isNonRetryableAuthOrConfigError(error: unknown): boolean {
  const status = extractErrorStatus(error);
  if (status === 400 || status === 401 || status === 403 || status === 404) {
    return true;
  }
  const msg = error instanceof Error ? error.message.toLowerCase() : String(error).toLowerCase();
  return (
    msg.includes("api_key_invalid") ||
    msg.includes("permission_denied") ||
    msg.includes("invalid api key") ||
    msg.includes("not_found")
  );
}

export function defaultShouldRetry(error: unknown): boolean {
  if (isNonRetryableAuthOrConfigError(error)) return false;
  if (isRateLimitError(error)) return true;

  const status = extractErrorStatus(error);
  if (status !== undefined && status >= 500) return true;

  const msg = error instanceof Error ? error.message.toLowerCase() : String(error).toLowerCase();
  return (
    msg.includes("timeout") ||
    msg.includes("etimedout") ||
    msg.includes("econnreset") ||
    msg.includes("econnrefused") ||
    msg.includes("fetch failed") ||
    msg.includes("unavailable") ||
    msg.includes("internal")
  );
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export async function withRetry<T>(
  operation: (attempt: number) => Promise<T>,
  options: RetryOptions = {}
): Promise<T> {
  const maxRetries = options.maxRetries ?? 2;
  const baseDelayMs = options.baseDelayMs ?? 800;
  const maxDelayMs = options.maxDelayMs ?? 10000;
  const shouldRetry = options.shouldRetry ?? defaultShouldRetry;

  let lastError: unknown;

  for (let attempt = 1; attempt <= maxRetries + 1; attempt++) {
    try {
      return await operation(attempt);
    } catch (error) {
      lastError = error;
      const canRetry = attempt <= maxRetries && shouldRetry(error);
      if (!canRetry) {
        throw error;
      }

      const multiplier = isRateLimitError(error) ? 1.5 : 1;
      const exponential = baseDelayMs * Math.pow(2, attempt - 1) * multiplier;
      const jitter = Math.floor(Math.random() * 250);
      const delayMs = Math.min(maxDelayMs, Math.round(exponential + jitter));

      options.onRetry?.(attempt, delayMs, error);
      await sleep(delayMs);
    }
  }

  throw lastError;
}
