export type LogLevel = "debug" | "info" | "warn" | "error";

declare const process: { env?: Record<string, string | undefined> } | undefined;

const levelWeights: Record<LogLevel, number> = {
  debug: 0,
  info: 1,
  warn: 2,
  error: 3,
};

function getEnvLogLevel(): LogLevel {
  try {
    // Deno environment
    if (typeof Deno !== "undefined" && Deno.env) {
      return (Deno.env.get("LOG_LEVEL") as LogLevel) || "info";
    }
  } catch {
    // ignore if Deno.env is not accessible
  }
  // Node environment
  if (typeof process !== "undefined" && process.env) {
    return (process.env.LOG_LEVEL as LogLevel) || "info";
  }
  return "info";
}

class Logger {
  private level: LogLevel;

  constructor(level: LogLevel = getEnvLogLevel()) {
    this.level = level;
  }

  setLevel(level: LogLevel) {
    this.level = level;
  }

  private shouldLog(level: LogLevel) {
    return levelWeights[level] >= levelWeights[this.level];
  }

  debug(...args: unknown[]) {
    if (this.shouldLog("debug")) console.debug(...args);
  }

  info(...args: unknown[]) {
    if (this.shouldLog("info")) console.info(...args);
  }

  warn(...args: unknown[]) {
    if (this.shouldLog("warn")) console.warn(...args);
  }

  error(...args: unknown[]) {
    if (this.shouldLog("error")) console.error(...args);
  }
}

const logger = new Logger();
export default logger;
export { Logger };
