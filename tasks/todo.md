# TODO — openclaw-sessions-console UI/UX polish

Source: `tasks/openclaw-sessions-console-polish-prd.md`

## P0
- [x] Chat-style transcript layout (speaker badges, readable message body)
- [x] Session classification (Human-led / Agent-internal / Mixed) + tooltip
- [x] Participant chips in session header
- [x] Tool calls as inline collapsible blocks (collapsed by default) + hide toggle
- [x] Admin Mode toggle/drawer; hide destructive actions by default
- [x] Separate action groupings: Read-only vs Indexing vs Admin
- [x] Clarify search semantics (placeholders, labels, help text)

## P1
- [ ] Right-side Details drawer with tabs (Tool Calls / Graph / Raw)
- [ ] Tool calls list filters + jump-to-transcript
- [ ] Richer session rows (badges/snippets)
- [ ] Per-message raw JSON expander
- [ ] Keyboard shortcuts

## P2
- [ ] Saved searches
- [ ] Advanced search help (operators/examples)
- [ ] Export bundle (metadata + tool calls + graph)
- [ ] Accessibility pass (focus states, contrast)

## Roadmap — ChatGPT/Gemini-like Session History (retention-first)

### R1 — Source-aware history and trust (current sprint)
- [x] Add session source filter: `all | transcripts | memory | logs | archives`
- [x] Add indexing coverage card (on-disk files, indexed rows, stale/missing counters)
- [x] Add explicit source badges in session rows and header
- [x] Add safe limit clamp + paging-ready API semantics

### R2 — History rail UX
- [x] Compact conversation rows (title, relative time, snippet, source badge)
- [x] Relative time + infinite scroll / load more behavior
- [x] Last-opened session persistence + scroll-position restore
- [x] Better title generation + inline rename
- [x] Recently-opened sort option

### R3 — Retention and durability
- [x] Archive snapshot job for append-only history preservation
- [x] Optional archive indexing toggle (live vs archive separation)
- [x] Coverage warning banner when indexed set < discovered set
- [x] Restore path from archive snapshots into active view

### R4 — Operator intelligence
- [x] Cost/usage overlays by session (where available)
- [x] High-signal timeline markers (user turns, tool bursts, errors)
- [x] Preset views (Clean, Forensics, Tool Debug, Human/Agent only)

### Perf / scale hardening
- [x] Reduce sidebar summary N+1 calls (hydrate classifications lazily only when class-based sort/group is active)
- [x] Auto-load additional sessions on sidebar near-bottom scroll (infinite-scroll behavior)
- [x] Chunked sidebar DOM rendering to avoid long main-thread stalls on large lists
- [x] Soft virtualization guardrail (render-node cap + incremental render-more)
- [ ] Add fully virtualized session list for very large histories (strict windowing)
