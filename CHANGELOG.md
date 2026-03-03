# Changelog

All notable changes to this project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and this project follows [Semantic Versioning](https://semver.org/).

## [Unreleased]

### Added
- Project-local session-console folders for data/memory/logs by default.
- Memory markdown + logs indexing support as first-class session sources.
- Source filter in sidebar (`all/transcripts/memory/logs`).
- Coverage API/card (`/api/index/coverage`) showing discovered vs indexed counts.

### Changed
- Reindex now prunes stale sessions that no longer exist on disk.
- `/api/sessions` now clamps `limit` and supports `source` filtering.

## [0.1.0] - 2026-02-27

### Added
- Local-only web console for inspecting OpenClaw session transcripts.
- SQLite + FTS5 index (rebuildable cache) over append-only JSONL transcripts.
- Session list/search, transcript viewer, tool-call viewer, and message edge/graph view.
- Admin actions: backup / clear / restore with explicit confirm-gate.
- Security hardening:
  - local-only bind guard
  - shared-token auth (optional) with localhost fallback
  - rate limiting for mutating endpoints
  - append-only JSONL audit log with request-id + actor attribution
- Test suite for hardening + failure paths (`node --test`).
