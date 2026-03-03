import fs from 'node:fs';
import path from 'node:path';
import { globSync } from 'glob';
import { config } from '../../vendor/nerve/config.js';

function stamp() {
  const d = new Date();
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getUTCFullYear()}${p(d.getUTCMonth() + 1)}${p(d.getUTCDate())}T${p(d.getUTCHours())}${p(d.getUTCMinutes())}${p(d.getUTCSeconds())}Z`;
}

export function snapshotAllSessions() {
  const files = globSync(path.join(config.agentsRoot, '*/sessions/*.jsonl')).sort();
  const runId = stamp();
  const root = path.join(config.archiveRoot, runId);
  fs.mkdirSync(root, { recursive: true });

  let copied = 0;
  for (const src of files) {
    const rel = path.relative(config.agentsRoot, src);
    const dest = path.join(root, rel);
    fs.mkdirSync(path.dirname(dest), { recursive: true });
    fs.copyFileSync(src, dest);
    copied += 1;
  }

  return { runId, archivePath: root, filesCopied: copied };
}

export function restoreArchiveFile(archiveFile) {
  if (!archiveFile || !fs.existsSync(archiveFile)) throw new Error('archive file not found');
  const rel = path.relative(config.archiveRoot, archiveFile);
  const parts = rel.split(path.sep);
  if (parts.length < 3) throw new Error('invalid archive file layout');
  const targetRel = parts.slice(1).join(path.sep); // strip runId
  const dest = path.join(config.agentsRoot, targetRel);
  fs.mkdirSync(path.dirname(dest), { recursive: true });
  fs.copyFileSync(archiveFile, dest);
  return { archiveFile, restoredTo: dest };
}
