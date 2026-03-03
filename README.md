# openclaw-sessions-console

Local, forensic sessions console for OpenClaw.

- **Source of truth:** append-only OpenClaw transcripts: `~/.openclaw/agents/*/sessions/*.jsonl`
- **Index:** SQLite + FTS5 (rebuildable cache for fast search/UI)
- **Safety posture:** **local-only bind** by default, confirm-gated destructive actions, optional token auth, rate limiting, append-only audit log.

> This is an internal ops tool. It is not designed for internet-facing deployment.

## Install / run

### Quick start (local)

```bash
cd ~/.openclaw/workspace/openclaw-sessions-console

# first time (or after pulling updates)
npm install

# run the server (dev mode)
npm run dev

# or run production mode
# npm run prod
```

Open:
- http://127.0.0.1:3090

Notes:
- This tool is intended to bind **locally** (127.0.0.1) by default.
- Source-of-truth transcripts are read from: `~/.openclaw/agents/*/sessions/*.jsonl`

## What you can do

- Browse sessions across agents
- Full-text search (FTS)
- Source-aware history filtering (transcripts, memory, logs, archives)
- Coverage card showing discovered vs indexed sources
- Archive snapshot action to preserve live sessions into append-only archive copies
- Two-stage session navigation in the sidebar:
  - single-click to open an inline preview (participants, classification, snippets)
  - explicit **Open** button (or double-click row) to load the full transcript
- Remembers last-open session + transcript scroll position per session
- Sort option for recently-opened sessions
- Pin sessions to the top of the sidebar (persisted in localStorage)
- View:
  - transcript messages
  - extracted tool calls (with name filter + errors-only option in Details tab)
  - message parent/edge graph
- Collapse/hide “Thinking” blocks independently from tool-call visibility
- Keyboard shortcuts for navigation (`/`, `↑/↓`, `Enter`, `P`)
- View options panel for transcript cleanliness controls + presets (Clean/Forensics/Balanced)
- Details panel includes timeline markers (user turns, tools, potential errors)
- Session header shows lightweight usage overlays (message/tool counts + tokens when metadata exists)
- Admin actions:
  - backup agent/session
  - clear agent/session (**confirm required**)
  - restore from backup (**confirm required**)
  - restore a selected archive session back into active agent sessions (**confirm required**)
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

## UI persistence (localStorage)

Client-only preferences are stored locally in the browser:

- `ocsc:pins:v1` → pinned session ids for sidebar pinning
- `ocsc:thinking-prefs:v1` → thinking visibility/collapse defaults
- `oc-theme` → theme selection

Pinned sessions respect current search/filter results (only matching pinned sessions are shown).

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
