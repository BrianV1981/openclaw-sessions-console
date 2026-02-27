import { reindexAll } from '../server/lib/indexer.js';
import '../server/lib/db.js';

const out = reindexAll();
console.log(JSON.stringify(out, null, 2));
