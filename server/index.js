import fs from 'node:fs';
import { validateConfig, config } from '../vendor/nerve/config.js';
import { reindexAll } from './lib/indexer.js';
import './lib/db.js';
import { createApp } from './app.js';

validateConfig();
for (const dir of [config.dataDir, config.memoryRoot, config.logsRoot, config.archiveRoot]) {
  if (dir) fs.mkdirSync(dir, { recursive: true });
}

const app = createApp();
const boot = reindexAll();
console.log(`[index] initial scan indexed ${boot.filesIndexed} transcript files, ${boot.memoryFilesIndexed || 0} memory files, ${boot.logFilesIndexed || 0} log files, ${boot.archiveFilesIndexed || 0} archive files`);

app.listen(config.port, config.host, () => {
  console.log(`openclaw-sessions-console listening on http://${config.host}:${config.port}`);
});
