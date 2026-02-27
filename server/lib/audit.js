import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { config } from '../../vendor/nerve/config.js';

const auditDir = config.dataDir;
if (!fs.existsSync(auditDir)) fs.mkdirSync(auditDir, { recursive: true });

export const auditLogPath = path.join(auditDir, 'audit.jsonl');

function hashPayload(body) {
  try {
    const text = body == null ? '' : JSON.stringify(body);
    return crypto.createHash('sha256').update(text).digest('hex');
  } catch {
    return crypto.createHash('sha256').update('[unserializable]').digest('hex');
  }
}

export function writeAuditEvent({ req, endpoint, result, error, identifiers = {} }) {
  const event = {
    timestamp: new Date().toISOString(),
    requestId: req.requestId,
    actor: req.auditContext?.actor || 'unknown',
    endpoint,
    method: req.method,
    payloadHash: hashPayload(req.body),
    confirmPresent: Boolean(req.body && Object.prototype.hasOwnProperty.call(req.body, 'confirm')),
    result,
    error: error ? String(error).slice(0, 300) : null,
    ...identifiers,
  };
  fs.appendFileSync(auditLogPath, `${JSON.stringify(event)}\n`, { encoding: 'utf8', mode: 0o600, flag: 'a' });
  return event;
}
