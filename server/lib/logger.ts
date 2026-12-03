type LogLevel = "debug" | "info" | "warn" | "error";

interface LogPayload {
  [key: string]: unknown;
}

function formatLog(level: LogLevel, scope: string, message: string, meta?: LogPayload) {
  const entry = {
    timestamp: new Date().toISOString(),
    level,
    scope,
    message,
    ...(meta ? { meta } : {}),
  };
  return JSON.stringify(entry);
}

export const logger = {
  debug(scope: string, message: string, meta?: LogPayload) {
    if (process.env.NODE_ENV !== "production") {
      console.debug(formatLog("debug", scope, message, meta));
    }
  },
  info(scope: string, message: string, meta?: LogPayload) {
    console.info(formatLog("info", scope, message, meta));
  },
  warn(scope: string, message: string, meta?: LogPayload) {
    console.warn(formatLog("warn", scope, message, meta));
  },
  error(scope: string, message: string, meta?: LogPayload) {
    console.error(formatLog("error", scope, message, meta));
  },
};
