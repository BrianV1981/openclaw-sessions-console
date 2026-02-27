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

export function reindexAll() {
  const files = globSync(path.join(config.agentsRoot, '*/sessions/*.jsonl')).sort();
  const op = [];
  for (const file of files) {
    op.push(indexOne(file));
  }
  return { filesIndexed: files.length, operations: op.flat() };
}

export function indexOne(file) {
  const ops = [];
  if (!fs.existsSync(file)) return [{ kind: 'skip_missing', file }];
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

  if (!session?.id) return [{ kind: 'skip_no_session_header', file }];
  const { agent } = parseAgentAndSession(file);

  const tx = db.transaction(() => {
    db.prepare('DELETE FROM messages_fts WHERE session_id = ?').run(session.id);
    db.prepare('DELETE FROM tool_calls WHERE session_id = ?').run(session.id);
    db.prepare('DELETE FROM messages WHERE session_id = ?').run(session.id);
    db.prepare('DELETE FROM edges WHERE session_id = ?').run(session.id);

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
      session.id,
      agent,
      file,
      session.timestamp || null,
      messages[messages.length - 1]?.ts || null,
      session.parentSession || null,
      hashTitle(firstText, session.id),
      session.cwd || null,
      messages.length,
      toolCalls.length,
      messages[messages.length - 1]?.ts || null,
      JSON.stringify(session),
      nowIso(),
    );

    const insMsg = db.prepare(`INSERT INTO messages
      (message_id, session_id, parent_message_id, ts, role, type, content_text, content_json, raw_json)
      VALUES (@message_id, ?, @parent_message_id, @ts, @role, @type, @content_text, @content_json, @raw_json)`);
    const insFts = db.prepare('INSERT INTO messages_fts (session_id, message_id, role, content_text) VALUES (?, ?, ?, ?)');
    for (const m of messages) {
      insMsg.run(session.id, m);
      insFts.run(session.id, m.message_id, m.role, m.content_text || '');
    }

    const insTool = db.prepare(`INSERT INTO tool_calls
      (session_id, message_id, tool_call_id, tool_name, arguments_json, result_json, ts, raw_json)
      VALUES (@session_id,@message_id,@tool_call_id,@tool_name,@arguments_json,@result_json,@ts,@raw_json)`);
    for (const t of toolCalls) insTool.run({ session_id: session.id, ...t });

    const insEdge = db.prepare('INSERT INTO edges (session_id, edge_type, parent_id, child_id, metadata_json) VALUES (?, ?, ?, ?, ?)');
    for (const e of edges) insEdge.run(session.id, e.edge_type, e.parent_id, e.child_id, e.metadata_json);

    if (session.parentSession) {
      insEdge.run(session.id, 'session_parent_file', session.parentSession, file, JSON.stringify({ kind: 'cross_session' }));
    }
  });

  tx();
  ops.push({ kind: 'indexed', file, sessionId: session.id, messages: messages.length, toolCalls: toolCalls.length });
  return ops;
}

export function scanForNew() {
  return reindexAll();
}
