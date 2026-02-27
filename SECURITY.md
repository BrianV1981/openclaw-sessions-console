# Security

This console is designed to run **locally** and to treat OpenClaw session transcripts as sensitive forensic data.

## Threat model (practical)

- **Primary risk:** accidental exposure of local transcripts or destructive filesystem actions.
- **Assumption:** the machine running this app is trusted; the browser is local.
- **Non-goal:** internet-facing deployment.

## Hardening features

### Local-only bind (default + enforced)
- Default bind is `127.0.0.1`.
- Startup rejects non-local host values.

### Optional shared-token auth
If you configure tokens, the API supports:
- `x-openclaw-token: <token>`
- `x-api-token: <token>`
- `Authorization: Bearer <token>`

**Localhost fallback:** when tokens are configured and the request is from localhost, missing token requests may still be allowed (actor=`localhost`).

**Bad token:** if a token header is provided and invalid, the request is rejected with `401`.

### Rate limiting
- Mutating methods (`POST/PUT/PATCH/DELETE`) under `/api` are rate-limited.
- Default: **30 requests / minute** (configurable).

### Confirm-gate for destructive actions
Clear/restore endpoints require JSON body:

```json
{ "confirm": "CONFIRM" }
```

### Append-only audit log
- Primary audit store is append-only JSONL: `DATA_DIR/audit.jsonl`.
- Audit events are written for mutating requests **including failure paths**.

## Recommended usage

- Run only on a trusted workstation.
- Keep bind local-only.
- If you ever add a reverse proxy or container networking: enable auth tokens and re-evaluate localhost fallback.
