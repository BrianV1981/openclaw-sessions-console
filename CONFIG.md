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

## Data directory

The console stores its rebuildable SQLite cache + audit log under `DATA_DIR`.

- `DATA_DIR` (optional)
  - If omitted, a safe default is used by the server.

Key files:
- `DATA_DIR/index.sqlite` (rebuildable cache)
- `DATA_DIR/audit.jsonl` (append-only audit log; authoritative for audit)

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
