import crypto from 'node:crypto';
import { config } from '../../vendor/nerve/config.js';
import { writeAuditEvent } from './audit.js';

const LOCAL_IPS = new Set(['127.0.0.1', '::1', '::ffff:127.0.0.1']);

function safeEqual(a, b) {
  const aa = Buffer.from(String(a));
  const bb = Buffer.from(String(b));
  if (aa.length !== bb.length) return false;
  return crypto.timingSafeEqual(aa, bb);
}

export function isLocalhost(req) {
  const ip = req.ip || req.socket?.remoteAddress || '';
  return LOCAL_IPS.has(ip);
}

export function parseAuthToken(req) {
  const header = req.get('x-openclaw-token') || req.get('x-api-token');
  if (header) return header.trim();
  const auth = req.get('authorization') || '';
  if (auth.toLowerCase().startsWith('bearer ')) return auth.slice(7).trim();
  return '';
}

export function resolveActor(req) {
  const providedToken = parseAuthToken(req);
  const tokenEntries = config.authTokens;

  if (providedToken) {
    const hit = tokenEntries.find((t) => safeEqual(t.token, providedToken));
    if (hit) return { ok: true, actor: `token:${hit.id}`, via: 'token' };
    return { ok: false, actor: 'unknown', via: 'invalid-token', error: 'invalid_token' };
  }

  if (tokenEntries.length === 0) {
    return { ok: true, actor: isLocalhost(req) ? 'localhost' : 'unknown', via: 'no-auth-config' };
  }

  if (isLocalhost(req)) {
    return { ok: true, actor: 'localhost', via: 'localhost-fallback' };
  }

  return { ok: false, actor: 'unknown', via: 'missing-token', error: 'missing_token' };
}

const buckets = new Map();

export function resetRateLimitBuckets() {
  buckets.clear();
}

export function rateLimitMutations(req, res, next) {
  if (!config.rateLimitEnabled) return next();
  if (!['POST', 'PUT', 'PATCH', 'DELETE'].includes(req.method)) return next();

  const actor = req.auditContext?.actor || 'unknown';
  const key = `${actor}:${req.ip || 'unknown'}`;
  const now = Date.now();
  const windowMs = config.rateLimitWindowMs;
  const max = config.rateLimitMax;

  const row = buckets.get(key);
  if (!row || row.resetAt <= now) {
    buckets.set(key, { count: 1, resetAt: now + windowMs });
    return next();
  }

  if (row.count >= max) {
    res.set('retry-after', String(Math.ceil((row.resetAt - now) / 1000)));
    return res.status(429).json({ error: 'rate_limited' });
  }

  row.count += 1;
  return next();
}

export function withRequestId(req, res, next) {
  const incoming = req.get('x-request-id');
  const requestId = incoming && incoming.trim() ? incoming.trim() : crypto.randomUUID();
  req.requestId = requestId;
  res.set('x-request-id', requestId);
  next();
}

export function authMiddleware(req, res, next) {
  const result = resolveActor(req);
  req.auditContext = { actor: result.actor };
  if (!result.ok) {
    if (['POST', 'PUT', 'PATCH', 'DELETE'].includes(req.method)) {
      writeAuditEvent({
        req,
        endpoint: req.path,
        result: 'error',
        error: result.error || 'unauthorized',
      });
    }
    return res.status(401).json({ error: result.error || 'unauthorized' });
  }
  return next();
}
