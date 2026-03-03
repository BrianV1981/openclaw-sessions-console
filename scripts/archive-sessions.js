import { snapshotAllSessions } from '../server/lib/archive.js';

const out = snapshotAllSessions();
console.log(JSON.stringify(out, null, 2));
