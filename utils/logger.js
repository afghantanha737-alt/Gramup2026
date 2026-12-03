'use strict';

const crypto = require('crypto');

const REDACTED = '[REDACTED]';
const SENSITIVE_KEY = /(authorization|cookie|token|secret|password|private.?key|api.?key|init.?data|mongo.?uri|idempotency.?key)(?!hash)/i;
const MAX_STRING_LENGTH = 1000;

function sanitize(value, depth = 0) {
  if (depth > 4) return '[MAX_DEPTH]';
  if (value instanceof Error) return serializeError(value);
  if (typeof value === 'string') return value.length > MAX_STRING_LENGTH ? `${value.slice(0, MAX_STRING_LENGTH)}…` : value;
  if (typeof value === 'bigint') return value.toString();
  if (value === null || typeof value === 'number' || typeof value === 'boolean') return value;
  if (Array.isArray(value)) return value.slice(0, 50).map(item => sanitize(item, depth + 1));
  if (value && typeof value === 'object') {
    return Object.keys(value).slice(0, 100).reduce((result, key) => {
      result[key] = SENSITIVE_KEY.test(key) ? REDACTED : sanitize(value[key], depth + 1);
      return result;
    }, {});
  }
  return String(value);
}

function serializeError(error) {
  if (!error) return null;
  return {
    name: String(error.name || 'Error'),
    message: String(error.message || error).slice(0, MAX_STRING_LENGTH),
    ...(error.code ? { code: String(error.code).slice(0, 120) } : {}),
    ...(Number.isInteger(error.statusCode) ? { statusCode: error.statusCode } : {})
  };
}

function hashIdentifier(value) {
  const raw = String(value || '').trim();
  return raw ? crypto.createHash('sha256').update(raw).digest('hex').slice(0, 16) : null;
}

function write(level, event, fields = {}) {
  const payload = {
    at: new Date().toISOString(),
    level,
    event: String(event || 'application_event').slice(0, 120),
    ...sanitize(fields)
  };
  const output = JSON.stringify(payload);
  const sink = level === 'error' ? console.error : level === 'warn' ? console.warn : console.info;
  sink(output);
}

const logger = {
  info(event, fields) { write('info', event, fields); },
  warn(event, fields) { write('warn', event, fields); },
  error(event, fields) { write('error', event, fields); },
  serializeError,
  hashIdentifier,
  sanitize
};

module.exports = logger;
