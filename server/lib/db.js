import fs from 'node:fs';
import path from 'node:path';
import Database from 'better-sqlite3';
import { config } from '../../vendor/nerve/config.js';

const dataDir = config.dataDir;
if (!fs.existsSync(dataDir)) fs.mkdirSync(dataDir, { recursive: true });

export const dbPath = path.join(dataDir, 'index.sqlite');
export const db = new Database(dbPath);

db.pragma('journal_mode = WAL');
db.pragma('foreign_keys = ON');

db.exec(`
CREATE TABLE IF NOT EXISTS sessions (
  id TEXT PRIMARY KEY,
  agent_name TEXT NOT NULL,
  session_file TEXT NOT NULL UNIQUE,
  session_started_at TEXT,
  session_ended_at TEXT,
  parent_session_file TEXT,
  title TEXT,
  cwd TEXT,
  message_count INTEGER NOT NULL DEFAULT 0,
  tool_call_count INTEGER NOT NULL DEFAULT 0,
  last_message_at TEXT,
  metadata_json TEXT,
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS messages (
  rowid INTEGER PRIMARY KEY,
  message_id TEXT,
  session_id TEXT NOT NULL,
  parent_message_id TEXT,
  ts TEXT,
  role TEXT,
  type TEXT,
  content_text TEXT,
  content_json TEXT,
  raw_json TEXT NOT NULL,
  FOREIGN KEY(session_id) REFERENCES sessions(id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS idx_messages_session_ts ON messages(session_id, ts);
CREATE INDEX IF NOT EXISTS idx_messages_messageid ON messages(message_id);

CREATE VIRTUAL TABLE IF NOT EXISTS messages_fts USING fts5(
  session_id UNINDEXED,
  message_id UNINDEXED,
  role,
  content_text,
  tokenize='porter unicode61'
);

CREATE TABLE IF NOT EXISTS tool_calls (
  id INTEGER PRIMARY KEY,
  session_id TEXT NOT NULL,
  message_id TEXT,
  tool_call_id TEXT,
  tool_name TEXT,
  arguments_json TEXT,
  result_json TEXT,
  ts TEXT,
  raw_json TEXT,
  FOREIGN KEY(session_id) REFERENCES sessions(id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS idx_tool_calls_session ON tool_calls(session_id);

CREATE TABLE IF NOT EXISTS edges (
  id INTEGER PRIMARY KEY,
  session_id TEXT NOT NULL,
  edge_type TEXT NOT NULL,
  parent_id TEXT,
  child_id TEXT,
  metadata_json TEXT,
  FOREIGN KEY(session_id) REFERENCES sessions(id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS idx_edges_session ON edges(session_id);

CREATE TABLE IF NOT EXISTS backups (
  id TEXT PRIMARY KEY,
  created_at TEXT NOT NULL,
  scope TEXT NOT NULL,
  agent_name TEXT,
  session_id TEXT,
  backup_path TEXT NOT NULL,
  source_path TEXT NOT NULL,
  op_log_json TEXT NOT NULL,
  sha256 TEXT
);
`);

export function nowIso() {
  return new Date().toISOString();
}
