import { Router } from 'express';
import { db } from '../lib/db.js';
import { backupAgent, backupSession, clearAgent, clearSession, restoreBackup } from '../lib/store-actions.js';
import { indexOne, reindexAll, scanForNew } from '../lib/indexer.js';
import { resolveInsideRoot } from '../../vendor/nerve/path-safety.js';
import { config } from '../../vendor/nerve/config.js';
import { writeAuditEvent } from '../lib/audit.js';

export const api = Router();

function statusForError(error) {
  const msg = String(error?.message || error);
  if (msg.includes('not found') || msg.includes('not Found')) return 404;
  if (msg.includes('confirmation required') || msg.includes('sessionFile is required') || msg.includes('invalid')) return 400;
  return 500;
}

function mutate(endpoint, getIdentifiers, fn) {
  return async (req, res) => {
    let identifiers = {};
    try {
      identifiers = typeof getIdentifiers === 'function' ? getIdentifiers(req) : {};
      const data = await fn(req);
      writeAuditEvent({ req, endpoint, result: 'ok', identifiers });
      res.json(data);
    } catch (error) {
      const status = statusForError(error);
      writeAuditEvent({ req, endpoint, result: 'error', error: error?.message || String(error), identifiers });
      res.status(status).json({ error: error?.message || 'request_failed' });
    }
  };
}

api.get('/health', (_req, res) => res.json({ ok: true }));

api.get('/sessions', (req, res) => {
  const { q = '', agent = '', limit = 200 } = req.query;
  let rows;
  if (q) {
    rows = db.prepare(`
      SELECT DISTINCT s.* FROM sessions s
      LEFT JOIN messages_fts f ON f.session_id = s.id
      WHERE (? = '' OR s.agent_name = ?)
        AND (s.title LIKE '%' || ? || '%' OR f.content_text MATCH ?)
      ORDER BY s.last_message_at DESC
      LIMIT ?`).all(agent, agent, q, q, Number(limit));
  } else {
    rows = db.prepare(`SELECT * FROM sessions WHERE (? = '' OR agent_name = ?) ORDER BY last_message_at DESC LIMIT ?`).all(agent, agent, Number(limit));
  }
  res.json({ sessions: rows });
});

api.get('/sessions/:id', (req, res) => {
  const s = db.prepare('SELECT * FROM sessions WHERE id = ?').get(req.params.id);
  if (!s) return res.status(404).json({ error: 'not_found' });
  res.json({ session: s });
});

api.get('/sessions/:id/messages', (req, res) => {
  const rows = db.prepare('SELECT * FROM messages WHERE session_id = ? ORDER BY rowid ASC').all(req.params.id);
  res.json({ messages: rows });
});

api.get('/sessions/:id/toolcalls', (req, res) => {
  const rows = db.prepare('SELECT * FROM tool_calls WHERE session_id = ? ORDER BY id ASC').all(req.params.id);
  res.json({ toolCalls: rows });
});

api.get('/sessions/:id/graph', (req, res) => {
  const edges = db.prepare('SELECT * FROM edges WHERE session_id = ? ORDER BY id ASC').all(req.params.id);
  const nodes = db.prepare('SELECT message_id, role, ts FROM messages WHERE session_id = ? AND message_id IS NOT NULL').all(req.params.id);
  res.json({ nodes, edges });
});

api.get('/backups', (_req, res) => {
  const rows = db.prepare('SELECT * FROM backups ORDER BY created_at DESC LIMIT 200').all();
  res.json({ backups: rows });
});

api.post('/actions/backup/agent/:agentName', mutate('/actions/backup/agent/:agentName', (req) => ({ agentId: req.params.agentName }), (req) => backupAgent(req.params.agentName)));

api.post('/actions/backup/session/:sessionId', mutate('/actions/backup/session/:sessionId', (req) => ({ sessionKey: req.params.sessionId }), (req) => backupSession(req.params.sessionId)));

api.post('/actions/clear/agent/:agentName', mutate('/actions/clear/agent/:agentName', (req) => ({ agentId: req.params.agentName }), (req) => clearAgent(req.params.agentName, req.body?.confirm)));

api.post('/actions/clear/session/:sessionId', mutate('/actions/clear/session/:sessionId', (req) => ({ sessionKey: req.params.sessionId }), (req) => clearSession(req.params.sessionId, req.body?.confirm)));

api.post('/actions/restore/:backupId', mutate('/actions/restore/:backupId', (req) => ({ backupId: req.params.backupId }), (req) => restoreBackup(req.params.backupId, req.body?.confirm)));

api.post('/index/reindex', mutate('/index/reindex', null, () => reindexAll()));

api.post('/index/rescan', mutate('/index/rescan', null, () => scanForNew()));

api.post('/index/session', mutate('/index/session', (req) => ({ sessionKey: req.body?.sessionFile }), async (req) => {
  const { sessionFile } = req.body || {};
  if (!sessionFile) throw new Error('sessionFile is required');
  const safe = await resolveInsideRoot(config.agentsRoot, sessionFile);
  if (!safe) throw new Error('invalid sessionFile path');
  return { operations: indexOne(safe) };
}));
