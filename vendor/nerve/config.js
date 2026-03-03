// Vendored/adapted from openclaw-nerve/server/lib/config.ts (low-coupling subset)
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HOME = process.env.HOME || os.homedir();
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PROJECT_ROOT = path.resolve(__dirname, '..', '..');

function parseAuthTokens() {
  const list = process.env.AUTH_TOKENS || '';
  const single = process.env.AUTH_TOKEN || '';
  const entries = [];
  if (list.trim()) {
    for (const part of list.split(',')) {
      const trimmed = part.trim();
      if (!trimmed) continue;
      const idx = trimmed.indexOf(':');
      if (idx <= 0) continue;
      const id = trimmed.slice(0, idx).trim();
      const token = trimmed.slice(idx + 1).trim();
      if (id && token) entries.push({ id, token });
    }
  }
  if (single.trim()) entries.push({ id: process.env.AUTH_TOKEN_ID || 'default', token: single.trim() });
  return entries;
}

export const config = {
  host: process.env.HOST || '127.0.0.1',
  port: Number(process.env.PORT || 3090),
  openclawHome: process.env.OPENCLAW_HOME || path.join(HOME, '.openclaw'),
  agentsRoot: process.env.OPENCLAW_AGENTS_ROOT || path.join(HOME, '.openclaw', 'agents'),
  memoryRoot: process.env.OPENCLAW_MEMORY_ROOT || path.join(PROJECT_ROOT, 'memory'),
  logsRoot: process.env.OPENCLAW_LOGS_ROOT || path.join(PROJECT_ROOT, 'logs'),
  archiveRoot: process.env.OPENCLAW_ARCHIVE_ROOT || path.join(PROJECT_ROOT, 'archives', 'sessions'),
  dataDir: process.env.DATA_DIR || path.join(PROJECT_ROOT, 'data'),
  authTokens: parseAuthTokens(),
  rateLimitEnabled: String(process.env.RATE_LIMIT_ENABLED || '1') !== '0',
  rateLimitWindowMs: Number(process.env.RATE_LIMIT_WINDOW_MS || 60_000),
  rateLimitMax: Number(process.env.RATE_LIMIT_MAX || 30),
};

export function validateConfig() {
  if (config.host !== '127.0.0.1' && config.host !== 'localhost' && config.host !== '::1') {
    throw new Error(`Refusing to start: HOST must be local-only. Got ${config.host}`);
  }
}
