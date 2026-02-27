# openclaw-sessions-console

Local, forensic sessions console for OpenClaw.

- **Source of truth:** append-only OpenClaw transcripts: `~/.openclaw/agents/*/sessions/*.jsonl`
- **Index:** SQLite + FTS5 (rebuildable cache for fast search/UI)
- **Safety posture:** **local-only bind** by default, confirm-gated destructive actions, optional token auth, rate limiting, append-only audit log.

> This is an internal ops tool. It is not designed for internet-facing deployment.

## Install / run

```bash
cd /home/kingb/.openclaw/workspace/openclaw-sessions-console
npm install
npm run dev
# or:
npm run prod
```

Open:
- http://127.0.0.1:3090

## What you can do

- Browse sessions across agents
- Full-text search (FTS)
- View:
  - transcript messages
  - extracted tool calls
  - message parent/edge graph
- Admin actions:
  - backup agent/session
  - clear agent/session (**confirm required**)
  - restore from backup (**confirm required**)
- Reindex/rescan transcripts

## API (selected)

- `GET /api/sessions?q=&agent=`
- `GET /api/sessions/:id`
- `GET /api/sessions/:id/messages`
- `GET /api/sessions/:id/toolcalls`
- `GET /api/sessions/:id/graph`

Actions:
- `POST /api/actions/backup/agent/:agentName`
- `POST /api/actions/backup/session/:sessionId`
- `POST /api/actions/clear/agent/:agentName` with `{ "confirm": "CONFIRM" }`
- `POST /api/actions/clear/session/:sessionId` with `{ "confirm": "CONFIRM" }`
- `POST /api/actions/restore/:backupId` with `{ "confirm": "CONFIRM" }`

Indexing:
- `POST /api/index/reindex`
- `POST /api/index/rescan`

## Security / configuration

- Security notes: see **`SECURITY.md`**
- Configuration/env vars: see **`CONFIG.md`**

## Smoke-test checklist

1. `npm install && npm run dev`
2. Open `http://127.0.0.1:3090` and verify session list populates.
3. Open a session and confirm transcript renders.
4. Search for a keyword you know exists.
5. Run a **backup** (safe), verify it shows in UI and/or via API.
6. Try a **clear** action and verify the confirm gate blocks without `confirm="CONFIRM"`.
7. Verify audit log appends for mutating operations.

## Vendored code

Low-coupling utilities adapted from `openclaw-nerve`:
- `vendor/nerve/config.js` (config + local bind guard)
- `vendor/nerve/path-safety.js` (safe path resolution)

## Versioning

See `CHANGELOG.md`. Current version is in `package.json`.
