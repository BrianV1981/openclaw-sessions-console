import fs from 'node:fs';
import path from 'node:path';
import { globSync } from 'glob';
import { db, nowIso } from './db.js';
import { extractText, parseLine } from './parser.js';
import { config } from '../../vendor/nerve/config.js';

function parseAgentAndSession(file) {
  const parts = file.split(path.sep);
  const i = parts.lastIndexOf('agents');
  const agent = i >= 0 ? parts[i + 1] : 'unknown';
  return { agent };
}

function hashTitle(firstMessageText, sessionId) {
  return (firstMessageText || sessionId || 'session').slice(0, 100);
}

function discoverTranscriptFiles() {
  return globSync(path.join(config.agentsRoot, '*/sessions/*.jsonl')).sort();
}

function discoverArchiveFiles() {
  if (!config.archiveRoot || !fs.existsSync(config.archiveRoot)) return [];
  return globSync(path.join(config.archiveRoot, '**/*.jsonl')).sort();
}

function discoverMemoryFiles() {
  if (!config.memoryRoot || !fs.existsSync(config.memoryRoot)) return [];
  return globSync(path.join(config.memoryRoot, '*.md')).sort();
}

function discoverLogFiles() {
  if (!config.logsRoot || !fs.existsSync(config.logsRoot)) return [];
  return globSync(path.join(config.logsRoot, '**/*.jsonl')).sort();
}

function upsertSessionBundle({ sessionId, agent, sessionFile, sessionStartedAt, sessionEndedAt, parentSessionFile = null, title, cwd = null, messages, toolCalls, edges, metadata }) {
  const tx = db.transaction(() => {
    db.prepare('DELETE FROM messages_fts WHERE session_id = ?').run(sessionId);
    db.prepare('DELETE FROM tool_calls WHERE session_id = ?').run(sessionId);
    db.prepare('DELETE FROM messages WHERE session_id = ?').run(sessionId);
    db.prepare('DELETE FROM edges WHERE session_id = ?').run(sessionId);

    db.prepare(`INSERT INTO sessions (
      id, agent_name, session_file, session_started_at, session_ended_at, parent_session_file,
      title, cwd, message_count, tool_call_count, last_message_at, metadata_json, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(id) DO UPDATE SET
      agent_name=excluded.agent_name,
      session_file=excluded.session_file,
      session_started_at=excluded.session_started_at,
      session_ended_at=excluded.session_ended_at,
      parent_session_file=excluded.parent_session_file,
      title=excluded.title,
      cwd=excluded.cwd,
      message_count=excluded.message_count,
      tool_call_count=excluded.tool_call_count,
      last_message_at=excluded.last_message_at,
      metadata_json=excluded.metadata_json,
      updated_at=excluded.updated_at`).run(
      sessionId,
      agent,
      sessionFile,
      sessionStartedAt || null,
      sessionEndedAt || null,
      parentSessionFile || null,
      title || sessionId,
      cwd || null,
      messages.length,
      toolCalls.length,
      messages[messages.length - 1]?.ts || sessionEndedAt || sessionStartedAt || null,
      JSON.stringify(metadata || {}),
      nowIso(),
    );

    const insMsg = db.prepare(`INSERT INTO messages
      (message_id, session_id, parent_message_id, ts, role, type, content_text, content_json, raw_json)
      VALUES (@message_id, ?, @parent_message_id, @ts, @role, @type, @content_text, @content_json, @raw_json)`);
    const insFts = db.prepare('INSERT INTO messages_fts (session_id, message_id, role, content_text) VALUES (?, ?, ?, ?)');
    for (const m of messages) {
      insMsg.run(sessionId, m);
      insFts.run(sessionId, m.message_id, m.role, m.content_text || '');
    }

    const insTool = db.prepare(`INSERT INTO tool_calls
      (session_id, message_id, tool_call_id, tool_name, arguments_json, result_json, ts, raw_json)
      VALUES (@session_id,@message_id,@tool_call_id,@tool_name,@arguments_json,@result_json,@ts,@raw_json)`);
    for (const t of toolCalls) insTool.run({ session_id: sessionId, ...t });

    const insEdge = db.prepare('INSERT INTO edges (session_id, edge_type, parent_id, child_id, metadata_json) VALUES (?, ?, ?, ?, ?)');
    for (const e of edges) insEdge.run(sessionId, e.edge_type, e.parent_id, e.child_id, e.metadata_json);
  });

  tx();
}

function parseMemoryFrontmatter(text) {
  if (!text.startsWith('---\n')) return {};
  const end = text.indexOf('\n---', 4);
  if (end === -1) return {};
  const block = text.slice(4, end).trim();
  const out = {};
  for (const line of block.split('\n')) {
    const idx = line.indexOf(':');
    if (idx <= 0) continue;
    const k = line.slice(0, idx).trim();
    const v = line.slice(idx + 1).trim();
    if (k && v) out[k] = v.replace(/^['"]|['"]$/g, '');
  }
  return out;
}

function parseSessionJsonl(file) {
  const text = fs.readFileSync(file, 'utf8');
  const lines = text.split('\n').filter(Boolean);
  let session = null;
  const messages = [];
  const toolCalls = [];
  const edges = [];
  let firstText = '';

  for (const line of lines) {
    const obj = parseLine(line);
    if (!obj) continue;

    if (obj.type === 'session') {
      session = obj;
      continue;
    }

    const msgId = obj.id || null;
    const parentId = obj.parentId || null;
    if (parentId && msgId) {
      edges.push({ edge_type: 'message_parent', parent_id: parentId, child_id: msgId, metadata_json: null });
    }

    if (obj.type === 'message') {
      const role = obj.message?.role || null;
      const msgContent = obj.message?.content ?? obj.message ?? obj;
      const contentText = extractText(msgContent);
      if (!firstText && contentText) firstText = contentText;
      messages.push({
        message_id: msgId,
        parent_message_id: parentId,
        ts: obj.timestamp || null,
        role,
        type: obj.type,
        content_text: contentText,
        content_json: JSON.stringify(msgContent ?? null),
        raw_json: JSON.stringify(obj),
      });

      const contentArr = Array.isArray(obj.message?.content) ? obj.message.content : [];
      for (const c of contentArr) {
        if (c?.type === 'toolCall') {
          toolCalls.push({
            message_id: msgId,
            tool_call_id: c.id || null,
            tool_name: c.name || null,
            arguments_json: JSON.stringify(c.arguments ?? null),
            result_json: null,
            ts: obj.timestamp || null,
            raw_json: JSON.stringify(c),
          });
        } else if (c?.type === 'toolResult') {
          toolCalls.push({
            message_id: msgId,
            tool_call_id: c.toolCallId || c.id || null,
            tool_name: c.toolName || null,
            arguments_json: null,
            result_json: JSON.stringify(c.result ?? c),
            ts: obj.timestamp || null,
            raw_json: JSON.stringify(c),
          });
        }
      }
    }
  }

  return { session, messages, toolCalls, edges, firstText };
}

export function reindexAll() {
  const transcriptFiles = discoverTranscriptFiles();
  const memoryFiles = discoverMemoryFiles();
  const logFiles = discoverLogFiles();
  const archiveFiles = discoverArchiveFiles();
  const files = [...transcriptFiles, ...memoryFiles, ...logFiles, ...archiveFiles];
  const op = [];

  for (const file of transcriptFiles) op.push(indexOne(file));
  for (const file of memoryFiles) op.push(indexMemoryFile(file));
  for (const file of logFiles) op.push(indexLogFile(file));
  for (const file of archiveFiles) op.push(indexArchiveFile(file));

  const prune = db.transaction(() => {
    const rows = db.prepare('SELECT id, session_file FROM sessions').all();
    const onDisk = new Set(files);
    let pruned = 0;
    for (const row of rows) {
      if (!onDisk.has(row.session_file)) {
        db.prepare('DELETE FROM sessions WHERE id = ?').run(row.id);
        pruned += 1;
      }
    }
    return pruned;
  });

  const prunedSessions = prune();
  if (prunedSessions) op.push([{ kind: 'pruned_missing_sessions', count: prunedSessions }]);

  return {
    filesIndexed: transcriptFiles.length,
    memoryFilesIndexed: memoryFiles.length,
    logFilesIndexed: logFiles.length,
    archiveFilesIndexed: archiveFiles.length,
    sessionsPruned: prunedSessions,
    operations: op.flat(),
  };
}

export function indexOne(file) {
  const ops = [];
  if (!fs.existsSync(file)) return [{ kind: 'skip_missing', file }];
  const { session, messages, toolCalls, edges, firstText } = parseSessionJsonl(file);

  if (!session?.id) return [{ kind: 'skip_no_session_header', file }];
  const { agent } = parseAgentAndSession(file);

  upsertSessionBundle({
    sessionId: session.id,
    agent,
    sessionFile: file,
    sessionStartedAt: session.timestamp || null,
    sessionEndedAt: messages[messages.length - 1]?.ts || null,
    parentSessionFile: session.parentSession || null,
    title: hashTitle(firstText, session.id),
    cwd: session.cwd || null,
    messages,
    toolCalls,
    edges,
    metadata: session,
  });

  ops.push({ kind: 'indexed', file, sessionId: session.id, messages: messages.length, toolCalls: toolCalls.length });
  return ops;
}

export function indexMemoryFile(file) {
  if (!fs.existsSync(file)) return [{ kind: 'skip_missing_memory', file }];
  const text = fs.readFileSync(file, 'utf8');
  const st = fs.statSync(file);
  const fm = parseMemoryFrontmatter(text);
  const sessionId = `memory:${path.basename(file, '.md')}`;
  const started = fm.date || new Date(st.mtimeMs).toISOString();
  const title = fm.title || path.basename(file, '.md');

  const messages = [{
    message_id: `${sessionId}:m1`,
    parent_message_id: null,
    ts: started,
    role: 'memory',
    type: 'memory_note',
    content_text: text,
    content_json: JSON.stringify({ file, frontmatter: fm }),
    raw_json: JSON.stringify({ kind: 'memory_md', file, frontmatter: fm }),
  }];

  upsertSessionBundle({
    sessionId,
    agent: 'memory',
    sessionFile: file,
    sessionStartedAt: started,
    sessionEndedAt: started,
    title: `Memory · ${title}`,
    cwd: null,
    messages,
    toolCalls: [],
    edges: [],
    metadata: { kind: 'memory_md', file, frontmatter: fm },
  });

  return [{ kind: 'indexed_memory', file, sessionId, messages: 1, toolCalls: 0 }];
}

export function indexLogFile(file) {
  if (!fs.existsSync(file)) return [{ kind: 'skip_missing_log', file }];
  const text = fs.readFileSync(file, 'utf8');
  const st = fs.statSync(file);
  const sessionId = `log:${path.relative(config.logsRoot, file).replaceAll(path.sep, '/').replace(/\.jsonl$/i, '')}`;
  const started = new Date(st.mtimeMs).toISOString();

  const lines = text.split('\n').filter(Boolean).slice(-500);
  const messages = lines.map((line, idx) => ({
    message_id: `${sessionId}:m${idx + 1}`,
    parent_message_id: idx > 0 ? `${sessionId}:m${idx}` : null,
    ts: started,
    role: 'log',
    type: 'log_line',
    content_text: line,
    content_json: JSON.stringify({ line }),
    raw_json: JSON.stringify({ kind: 'log_jsonl', file, line }),
  }));

  upsertSessionBundle({
    sessionId,
    agent: 'logs',
    sessionFile: file,
    sessionStartedAt: started,
    sessionEndedAt: started,
    title: `Logs · ${path.basename(file)}`,
    cwd: null,
    messages,
    toolCalls: [],
    edges: [],
    metadata: { kind: 'log_jsonl', file },
  });

  return [{ kind: 'indexed_log', file, sessionId, messages: messages.length, toolCalls: 0 }];
}

export function indexArchiveFile(file) {
  if (!fs.existsSync(file)) return [{ kind: 'skip_missing_archive', file }];
  const rel = path.relative(config.archiveRoot, file).replaceAll(path.sep, '/');
  const { session, messages, toolCalls, edges, firstText } = parseSessionJsonl(file);
  if (!session?.id) return [{ kind: 'skip_archive_no_session_header', file }];

  const sessionId = `archive:${rel.replace(/\.jsonl$/i, '')}`;
  upsertSessionBundle({
    sessionId,
    agent: 'archive',
    sessionFile: file,
    sessionStartedAt: session.timestamp || null,
    sessionEndedAt: messages[messages.length - 1]?.ts || null,
    parentSessionFile: session.parentSession || null,
    title: `Archive · ${hashTitle(firstText, session.id)}`,
    cwd: session.cwd || null,
    messages,
    toolCalls,
    edges,
    metadata: { ...session, originalSessionId: session.id, archiveRelativePath: rel },
  });

  return [{ kind: 'indexed_archive', file, sessionId, messages: messages.length, toolCalls: toolCalls.length }];
}

export function scanForNew() {
  return reindexAll();
}
