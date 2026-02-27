import express from 'express';
import cors from 'cors';
import morgan from 'morgan';
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { config } from '../vendor/nerve/config.js';
import { api } from './routes/api.js';
import { withRequestId, authMiddleware, rateLimitMutations } from './lib/security.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const publicDir = path.join(__dirname, '..', 'public');
if (!fs.existsSync(publicDir)) fs.mkdirSync(publicDir, { recursive: true });

export function createApp() {
  const app = express();
  app.use(cors({ origin: [`http://${config.host}:${config.port}`] }));
  app.use(express.json({ limit: '2mb' }));
  app.use(morgan('dev'));
  app.use(withRequestId);
  app.use('/api', authMiddleware, rateLimitMutations, api);
  app.use(express.static(publicDir));

  app.get('*', (_req, res) => {
    res.sendFile(path.join(publicDir, 'index.html'));
  });
  return app;
}
