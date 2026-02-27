import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { globSync } from 'glob';
import { config } from '../../vendor/nerve/config.js';
import { db, nowIso } from './db.js';

const backupRoot = path.join(config.dataDir, 'backups');
fs.mkdirSync(backupRoot, { recursive: true });

function sha256File(p) {
  const data = fs.readFileSync(p);
  return crypto.createHash('sha256').update(data).digest('hex');
}

function copyFile(src, dst) {
  fs.mkdirSync(path.dirname(dst), { recursive: true });
  fs.copyFileSync(src, dst);
}

function ensureConfirm(confirm) {
  if (confirm !== 'CONFIRM') throw new Error('Explicit confirmation required: send confirm="CONFIRM"');
}

export function backupAgent(agentName) {
  const files = globSync(path.join(config.agentsRoot, agentName, 'sessions/*.jsonl'));
  const backupId = `${Date.now()}_${agentName}`;
  const destDir = path.join(backupRoot, backupId);
  const ops = [];
  for (const src of files) {
    const rel = path.relative(config.agentsRoot, src);
    const dst = path.join(destDir, rel);
    copyFile(src, dst);
    ops.push({ op: 'copy', src, dst });
  }
  const marker = path.join(destDir, '_manifest.json');
  fs.writeFileSync(marker, JSON.stringify({ scope: 'agent', agentName, createdAt: nowIso(), count: files.length }, null, 2));

  db.prepare('INSERT INTO backups (id, created_at, scope, agent_name, session_id, backup_path, source_path, op_log_json, sha256) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)')
    .run(backupId, nowIso(), 'agent', agentName, null, destDir, path.join(config.agentsRoot, agentName), JSON.stringify(ops), sha256File(marker));
  return { backupId, backupPath: destDir, operations: ops };
}

export function backupSession(sessionId) {
  const row = db.prepare('SELECT session_file, agent_name FROM sessions WHERE id = ?').get(sessionId);
  if (!row) throw new Error('Session not found');
  const backupId = `${Date.now()}_${sessionId}`;
  const rel = path.relative(config.agentsRoot, row.session_file);
  const dst = path.join(backupRoot, backupId, rel);
  copyFile(row.session_file, dst);
  const ops = [{ op: 'copy', src: row.session_file, dst }];
  db.prepare('INSERT INTO backups (id, created_at, scope, agent_name, session_id, backup_path, source_path, op_log_json, sha256) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)')
    .run(backupId, nowIso(), 'session', row.agent_name, sessionId, path.dirname(dst), row.session_file, JSON.stringify(ops), sha256File(dst));
  return { backupId, backupPath: path.dirname(dst), operations: ops };
}

export function clearAgent(agentName, confirm) {
  ensureConfirm(confirm);
  const files = globSync(path.join(config.agentsRoot, agentName, 'sessions/*.jsonl'));
  const ops = [];
  for (const src of files) {
    fs.unlinkSync(src);
    ops.push({ op: 'delete', src });
  }
  return { cleared: files.length, operations: ops };
}

export function clearSession(sessionId, confirm) {
  ensureConfirm(confirm);
  const row = db.prepare('SELECT session_file FROM sessions WHERE id = ?').get(sessionId);
  if (!row) throw new Error('Session not found');
  fs.unlinkSync(row.session_file);
  return { cleared: 1, operations: [{ op: 'delete', src: row.session_file }] };
}

export function restoreBackup(backupId, confirm) {
  ensureConfirm(confirm);
  const backup = db.prepare('SELECT * FROM backups WHERE id = ?').get(backupId);
  if (!backup) throw new Error('Backup not found');
  const root = backup.backup_path;
  const files = globSync(path.join(root, '**/*.jsonl'));
  const ops = [];
  for (const src of files) {
    const rel = path.relative(root, src);
    const dst = path.join(config.agentsRoot, rel);
    copyFile(src, dst);
    ops.push({ op: 'restore_copy', src, dst });
  }
  return { restored: files.length, operations: ops, backup };
}
