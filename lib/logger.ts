export type LogLevel = 'debug' | 'info' | 'warn' | 'error';

const levelWeights: Record<LogLevel, number> = {
  debug: 0,
  info: 1,
  warn: 2,
  error: 3,
};

function getEnvLogLevel(): LogLevel {
  try {
    const deno = (globalThis as { Deno?: { env?: { get: (key: string) => string | undefined } } })
      .Deno;
    if (deno?.env) {
      const level = deno.env.get('LOG_LEVEL') as LogLevel | undefined;
      if (level) return level;
      const nodeEnv = deno.env.get('NODE_ENV');
      return nodeEnv === 'production' ? 'warn' : 'info';
    }
  } catch {
    // ignore if Deno.env is not accessible
  }
  if (typeof process !== 'undefined' && process.env) {
    if (process.env.LOG_LEVEL) {
      return process.env.LOG_LEVEL as LogLevel;
    }
    if (process.env.NODE_ENV === 'production') {
      return 'warn';
    }
    return 'info';
  }
  return 'info';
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
    if (this.shouldLog('debug')) console.debug(...args);
  }

  info(...args: unknown[]) {
    if (this.shouldLog('info')) console.info(...args);
  }

  warn(...args: unknown[]) {
    if (this.shouldLog('warn')) console.warn(...args);
  }

  error(...args: unknown[]) {
    if (this.shouldLog('error')) console.error(...args);
  }
}

const logger = new Logger();
export default logger;
export { Logger };
