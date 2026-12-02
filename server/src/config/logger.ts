import { env } from '../config/env.js';

type LogLevel = 'debug' | 'info' | 'warn' | 'error';

function formatLog(level: LogLevel, message: string, meta?: Record<string, unknown>): string {
  return JSON.stringify({
    timestamp: new Date().toISOString(),
    level,
    message,
    ...(meta ? { meta } : {}),
  });
}

export const logger = {
  debug(message: string, meta?: Record<string, unknown>): void {
    if (env.NODE_ENV === 'development') {
      console.debug(formatLog('debug', message, meta));
    }
  },
  info(message: string, meta?: Record<string, unknown>): void {
    if (env.NODE_ENV !== 'test') {
      console.info(formatLog('info', message, meta));
    }
  },
  warn(message: string, meta?: Record<string, unknown>): void {
    console.warn(formatLog('warn', message, meta));
  },
  error(message: string, meta?: Record<string, unknown>): void {
    console.error(formatLog('error', message, meta));
  },
};
