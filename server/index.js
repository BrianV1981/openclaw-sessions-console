import { validateConfig, config } from '../vendor/nerve/config.js';
import { reindexAll } from './lib/indexer.js';
import './lib/db.js';
import { createApp } from './app.js';

validateConfig();

const app = createApp();
const boot = reindexAll();
console.log(`[index] initial scan indexed ${boot.filesIndexed} files`);

app.listen(config.port, config.host, () => {
  console.log(`openclaw-sessions-console listening on http://${config.host}:${config.port}`);
});
