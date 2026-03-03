import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

let ctx;

function mkSessionFile(root, agent, id) {
  const dir = path.join(root, agent, 'sessions');
  fs.mkdirSync(dir, { recursive: true });
  const file = path.join(dir, `${id}.jsonl`);
  const lines = [
    JSON.stringify({ type: 'session', id, timestamp: new Date().toISOString(), cwd: '/tmp' }),
    JSON.stringify({ type: 'message', id: `${id}-m1`, timestamp: new Date().toISOString(), message: { role: 'user', content: 'hello' } }),
  ];
  fs.writeFileSync(file, `${lines.join('\n')}\n`, 'utf8');
  return file;
}

async function bootstrap() {
  if (ctx) return ctx;
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'ocsc-'));
  const agentsRoot = path.join(root, 'agents');
  const dataDir = path.join(root, 'data');
  mkSessionFile(agentsRoot, 'agentA', 'sess1');

  process.env.HOST = '127.0.0.1';
  process.env.OPENCLAW_AGENTS_ROOT = agentsRoot;
  process.env.DATA_DIR = dataDir;
  process.env.AUTH_TOKEN = 'super-secret';
  process.env.AUTH_TOKEN_ID = 'main';
  process.env.RATE_LIMIT_MAX = '5';
  process.env.RATE_LIMIT_WINDOW_MS = '60000';
  process.env.REQUIRE_BACKUP_BEFORE_CLEAR = '0';

  const { createApp } = await import('../server/app.js');
  await import('../server/lib/db.js');
  const { resetRateLimitBuckets } = await import('../server/lib/security.js');

  const app = createApp();
  const server = await new Promise((resolve) => {
    const s = app.listen(0, '127.0.0.1', () => resolve(s));
  });
  const port = server.address().port;

  const req = (method, route, { body, token, requestId } = {}) => {
    const headers = { 'content-type': 'application/json' };
    if (token !== undefined) headers['x-openclaw-token'] = token;
    if (requestId) headers['x-request-id'] = requestId;
    return fetch(`http://127.0.0.1:${port}${route}`, {
      method,
      headers,
      body: body ? JSON.stringify(body) : undefined,
    });
  };

  const auditPath = path.join(dataDir, 'audit.jsonl');
  const readAudit = () => {
    if (!fs.existsSync(auditPath)) return [];
    const text = fs.readFileSync(auditPath, 'utf8').trim();
    if (!text) return [];
    return text.split('\n').filter(Boolean).map((x) => JSON.parse(x));
  };

  ctx = { server, req, readAudit, resetRateLimitBuckets, agentsRoot };
  return ctx;
}

test.after(async () => {
  const c = await bootstrap();
  c.server.close();
});

test('auth fallback + token failure/success + audit actor/requestId', async () => {
  const c = await bootstrap();
  c.resetRateLimitBuckets();

  let res = await c.req('POST', '/api/index/reindex', { requestId: 'r-local' });
  assert.equal(res.status, 200);

  res = await c.req('POST', '/api/index/rescan', { token: 'wrong-token', requestId: 'r-bad' });
  assert.equal(res.status, 401);

  res = await c.req('POST', '/api/index/rescan', { token: 'super-secret', requestId: 'r-token' });
  assert.equal(res.status, 200);

  const events = c.readAudit();
  assert.ok(events.some((e) => e.requestId === 'r-local' && e.actor === 'localhost' && e.result === 'ok'));
  assert.ok(events.some((e) => e.requestId === 'r-token' && e.actor === 'token:main' && e.result === 'ok'));
  assert.ok(events.some((e) => e.requestId === 'r-bad' && e.result === 'error' && e.actor === 'unknown'));
});

test('confirm gate enforced and failure audited for destructive endpoints', async () => {
  const c = await bootstrap();
  c.resetRateLimitBuckets();

  await c.req('POST', '/api/index/reindex', { token: 'super-secret' });

  let res = await c.req('POST', '/api/actions/clear/session/sess1', { token: 'super-secret', body: {} });
  assert.equal(res.status, 400);

  res = await c.req('POST', '/api/actions/clear/session/sess1', { token: 'super-secret', body: { confirm: 'NOPE' } });
  assert.equal(res.status, 400);

  res = await c.req('POST', '/api/actions/clear/session/sess1', { token: 'super-secret', body: { confirm: 'CONFIRM' }, requestId: 'r-clear-ok' });
  assert.equal(res.status, 200);

  const events = c.readAudit().filter((e) => e.endpoint === '/actions/clear/session/:sessionId');
  assert.equal(events.length, 3);
  assert.ok(events.filter((e) => e.result === 'error').length >= 2);
  assert.ok(events.some((e) => e.requestId === 'r-clear-ok' && e.result === 'ok' && e.confirmPresent === true));
});

test('restore missing backup + partial fs failure are captured/audited', async () => {
  const c = await bootstrap();
  c.resetRateLimitBuckets();

  let res = await c.req('POST', '/api/actions/restore/missing-backup', { token: 'super-secret', body: { confirm: 'CONFIRM' }, requestId: 'r-restore-missing' });
  assert.equal(res.status, 404);

  const badFile = mkSessionFile(c.agentsRoot, 'agentErr', 'bad1');
  fs.chmodSync(badFile, 0o000);
  try {
    res = await c.req('POST', '/api/actions/backup/agent/agentErr', { token: 'super-secret', requestId: 'r-backup-fs' });
    assert.equal(res.status, 500);
  } finally {
    fs.chmodSync(badFile, 0o644);
  }

  const events = c.readAudit();
  assert.ok(events.some((e) => e.requestId === 'r-restore-missing' && e.result === 'error' && e.backupId === 'missing-backup'));
  assert.ok(events.some((e) => e.requestId === 'r-backup-fs' && e.result === 'error' && e.agentId === 'agentErr'));
});

test('rate limiting applies to mutating endpoints', async () => {
  const c = await bootstrap();
  c.resetRateLimitBuckets();

  const statuses = [];
  for (let i = 0; i < 6; i += 1) {
    const res = await c.req('POST', '/api/index/rescan', { token: 'super-secret' });
    statuses.push(res.status);
  }
  assert.deepEqual(statuses.slice(0, 5), [200, 200, 200, 200, 200]);
  assert.equal(statuses[5], 429);
});
