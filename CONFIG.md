# Configuration

This app is intentionally simple: configuration is environment-variable based.

## Run

```bash
npm install
npm run dev
# open http://127.0.0.1:3090
```

## Network binding

- `HOST` (default: `127.0.0.1`)
- `PORT` (default: `3090`)

The server enforces **local-only hosts** (loopback).

## Data + local project folders

By default, the console now keeps its local state inside the project folder.

- `DATA_DIR` (default: `<project>/data`)
- `OPENCLAW_MEMORY_ROOT` (default: `<project>/memory`)
- `OPENCLAW_LOGS_ROOT` (default: `<project>/logs`)
- `OPENCLAW_ARCHIVE_ROOT` (default: `<project>/archives/sessions`)

Key files:
- `DATA_DIR/index.sqlite` (rebuildable cache)
- `DATA_DIR/audit.jsonl` (append-only audit log; authoritative for audit)

Notes:
- Agent transcript source is still `OPENCLAW_AGENTS_ROOT` (`~/.openclaw/agents` by default).
- Memory markdown files under `<project>/memory/*.md` are indexed as memory sessions.
- JSONL files under `<project>/logs/**/*.jsonl` are indexed as log sessions.

## Auth tokens (optional)

You can configure either a single token:
- `AUTH_TOKEN=<token>`
- `AUTH_TOKEN_ID=<id>` (defaults to `default`)

Or multiple tokens:
- `AUTH_TOKENS="id1:token1,id2:token2"`

Accepted headers:
- `x-openclaw-token`
- `x-api-token`
- `Authorization: Bearer <token>`

## Rate limiting (optional)

- `RATE_LIMIT_ENABLED` (default: `true`)
- `RATE_LIMIT_WINDOW_MS` (default: `60000`)
- `RATE_LIMIT_MAX` (default: `30`)

Applied to mutating `/api` requests.

## Clear-action backup policy

- `REQUIRE_BACKUP_BEFORE_CLEAR` (default: `1`)
  - when enabled, `clear session`/`clear agent` requires an existing backup record first
  - set to `0` only if you intentionally want to bypass this safety guard
