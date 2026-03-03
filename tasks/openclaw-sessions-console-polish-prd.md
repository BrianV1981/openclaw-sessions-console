# PRD — UI/UX Polish: OpenClaw Sessions Console

Repo: `openclaw-sessions-console`

Primary design reference: **Open WebUI / ChatGPT-style layout** (left sidebar sessions + main chat view).

Owner: (TBD)

Status: Draft

---

## 1) Problem

The current UI is functional but *ops-heavy* and confusing under real usage:

- **Cognitive overload / unfamiliar layout**: The console’s main view mixes transcript, tool calls, and graph sections with minimal hierarchy. It does not feel like a modern chat viewer.
- **Ambiguous “who is talking to whom”**: The transcript shows `role` and timestamps, but does not clearly separate:
  - human↔agent conversation
  - agent↔agent coordination
  - tool I/O and system metadata
- **Dangerous actions are always visible**: Backup/clear/restore/index operations sit in one toolbar, encouraging misclicks and increasing fear/hesitation.
- **Tool calls dominate readability**: Tool calls are rendered as raw JSON; metadata is not collapsible and interrupts scanning.
- **Navigation and search semantics are unclear**: Search input hints don’t specify whether search runs against index vs transcript, what fields are searched, or how filters interact.

### Outcome we want
A UI that feels immediately familiar (ChatGPT/Open WebUI), makes actor context obvious at a glance, and reduces the chance of destructive mistakes—without turning the console into a complex product.

---

## 2) Users & use-cases

### Primary users
1. **OpenClaw operator / developer**
   - Finds a session by keyword/time/agent
   - Reads transcript quickly to understand what happened
   - Inspects tool calls only when needed
   - Validates indexing/search coverage
2. **Incident / forensic reviewer (local-only)**
   - Audits “what ran” (tools invoked, side effects)
   - Exports/backs up session(s)
   - Uses graph/edges to see causality / parent-child relationships

### Key use-cases
- **U1: Fast triage** — “What happened in the last hour?” (sort by recent, open session, scan).
- **U2: Explain agent behavior** — “Which agent said/decided X?” (actor badges, participant list).
- **U3: Tool-centric review** — “Which tool calls occurred and what were inputs/outputs?” (collapsible tool blocks + filters).
- **U4: Administrative operations** — backup / restore / clear with explicit mode + guardrails.
- **U5: Search across sessions** — search semantics: full-text vs title vs agent filter; result list is predictable.

---

## 3) Non-goals

- Not a multi-user hosted product; **no internet-facing assumptions**.
- Not a full chat client; **no message sending**.
- Not an advanced observability suite (no metrics dashboards, tracing, replay runner).
- No redesign of backend storage format beyond minimal actor/labeling additions needed for UI clarity.

---

## 4) UX principles

1. **Familiar layout first**: sidebar sessions + main transcript, with optional secondary panels.
2. **Transcript readability is sacred**: metadata is available but does not drown content.
3. **Make actor intent explicit**: every message shows speaker + audience classification.
4. **Progressive disclosure**: tool calls, raw JSON, and graphs are collapsible.
5. **Safe by default**: destructive actions are hidden behind **Admin Mode** and multi-step confirmation.
6. **Predictable search**: users understand what is being searched and filtered.

---

## 5) Information architecture (IA)

### Global navigation
Single-page app layout with 3 primary zones:

1. **Left sidebar (Sessions)**
   - Search + filters
   - Session list with preview metadata
2. **Main pane (Transcript)**
   - Session header (title, participants, classification)
   - Chat messages (human/agent/tool differentiated)
3. **Right drawer / panel (Details)** *(optional, collapsible)*
   - Tool calls browser
   - Graph / edges
   - Raw session metadata

### Top-level modes
- **Read-only mode (default)**
  - Browse, search, open sessions
  - View transcript + tool calls + graph
  - Export/backup allowed (safe operations)

- **Indexing mode (non-destructive, but impactful)**
  - Rescan / reindex controls
  - Status + last indexed time
  - Explanation of what changes (index cache only)

- **Admin Mode (danger)**
  - Clear session / clear agent
  - Restore backup
  - Audit log visible by default
  - Extra confirmation gates, strong warning copy

### Search semantics
- **Primary search box**: FTS query across indexed content
  - Default searches: message text, titles, agent name (if indexed)
  - Supports simple operators (document in UI):
    - quoted phrases: "..."
    - `agent:main` (if supported) or keep as separate field
- **Agent filter**: strict filter on `agent_name`.
- **Sort**: Most recent activity by default; optional sort by title.
- **Result preview**: last message time, message count, short snippet where query matches.

---

## 6) Data model implications (actor labels & classification)

The UI needs a consistent way to label messages across heterogeneous transcript sources.

### Core actor model
For each message, derive:
- `speaker_type`: `human | agent | tool | system | unknown`
- `speaker_id`: stable identifier (e.g., `user`, `agent:main`, `tool:functions.exec`)
- `participants[]`: set of humans/agents observed in the session

### Session interaction classification
Each session is labeled using **rules** computed from messages:

- **Human-led**
  - Condition: ≥1 `human` message exists AND human messages are not trivially empty
  - AND proportion of human messages (or presence of human initiating message) indicates a human is directing work.
  - Practical heuristic: first non-system message is human OR any human message exists in first N messages.

- **Agent-internal**
  - Condition: no human messages detected OR only system messages + agent messages + tool calls.

- **Mixed**
  - Condition: human messages exist but the session also includes agent↔agent exchanges (multiple agents) and/or extended autonomous tool activity after human input.

### Message-level labels
Each message displays:
- Speaker badge (human/agent/tool/system color + icon)
- Optional “to/from” participant chips when available (e.g., `agent:builder → agent:main`)
- “Tool call” message subtype rendered as a collapsible block

### Mapping from existing fields (current state)
Current UI displays `m.role`, `m.ts`, `m.message_id`, `m.content_text`.
Proposed mapping rules (implementation detail, but must be consistent):
- `role in {"user", "human"}` → `speaker_type=human`
- `role in {"assistant"}` with known agent context → `speaker_type=agent`
- Tool-call extracted records → `speaker_type=tool` (render separately / inline)
- Missing role → `unknown` and shown as neutral

---

## 7) Key screens & interactions (wireframes described)

### 7.1 App shell

**Layout (desktop)**

```
+--------------------------------------------------------------+
| Top bar: [OpenClaw Sessions Console]        [Mode: Read-only] |
+--------------------+-----------------------------------------+
| Sessions           | Session Header                           |
| [Search...      ]  |  Title / id                              |
| [Agent filter.. ]  |  Chips: participants, classification      |
| [Filters v]        |  Actions: Export/Backup  (safe)           |
|--------------------|-----------------------------------------|
|  session row        |  Transcript (chat-style)                 |
|  session row        |  - human msg bubble                      |
|  ...                |  - agent msg bubble                       |
|                     |  - tool call collapsed blocks            |
|                     |-----------------------------------------|
|                     |  Right drawer (toggle): Details          |
|                     |  Tabs: Tool Calls | Graph | Raw JSON      |
+--------------------+-----------------------------------------+
```

**Mobile / narrow**
- Sidebar collapses into a hamburger; transcript remains primary.

### 7.2 Sessions sidebar

- Session row contains:
  - Title (or session id)
  - Agent name
  - Last activity timestamp
  - Badges: `Human-led / Agent-internal / Mixed`
  - Optional: small icons for “contains tool calls”, “multiple agents”, “has backups”

Interactions:
- Clicking a session opens it without losing search state.
- Keyboard navigation (optional): ↑/↓ select, Enter open.

### 7.3 Session header

Shows:
- Title + id (copy button)
- Participant chips (e.g., `human`, `agent:main`, `agent:builder`)
- Session classification badge with tooltip explaining rule
- Primary actions (safe by default):
  - **Backup session**
  - **Copy link** (if deep-links supported)
  - **Download JSONL** (optional)

### 7.4 Transcript (chat-style)

Message item structure:
- Left rail: speaker badge (Human/Agent/Tool/System)
- Header line: speaker name + timestamp + message id (faded)
- Body: content
- Footer: small actions (copy, expand metadata)

Tool calls:
- Render inline as **collapsed cards** (Open WebUI style):
  - Title: `Tool call: functions.exec` (or similar)
  - Subtitle: status (ok/error), duration if available
  - Expand reveals input parameters + output
- Provide toggles:
  - “Show tool calls inline” (default ON but collapsed)
  - “Hide tool calls” (for pure transcript reading)

Metadata:
- Per-message “⋯” menu → “View raw JSON”, “Copy message JSON”, “Copy content”.

### 7.5 Details drawer (right panel)

Tabbed drawer with:
1. **Tool Calls** (table/list)
   - Filter by tool name, error-only
   - Clicking a tool call scrolls transcript to its location and expands it
2. **Graph**
   - Simple parent-child edges list + optional small visualization
   - Clicking node navigates to message
3. **Raw**
   - Raw session object + selected message JSON

### 7.6 Modes & dangerous actions

**Mode selector** (top bar):
- Read-only
- Indexing
- Admin

**Indexing mode panel** (non-destructive)
- Buttons:
  - Rescan transcripts (discover new files)
  - Reindex (rebuild FTS)
- Copy that explains:
  - Rescan updates the index from disk
  - Reindex rebuilds cache; does not modify transcripts

**Admin mode drawer**
- When toggled on:
  - UI theme accent changes (e.g., red outline) to signal danger
  - Shows destructive actions:
    - Clear session
    - Clear agent
    - Restore backup
  - Always shows audit log panel

Confirmation pattern (Admin actions):
- Step 1: Click action
- Step 2: Modal explains consequence + requires typed confirmation string
- Step 3: Action executes, toast + audit log entry

---

## 8) Feature backlog (prioritized)

### P0 (must-have: safety + clarity + familiar layout)
1. **Chat-style transcript layout** (bubble/list styling, speaker badges)
2. **Session classification** badge (Human-led / Agent-internal / Mixed) + tooltip
3. **Participant chips** in session header; derive from transcript
4. **Tool calls rendered as collapsible blocks** (inline, collapsed by default)
5. **Admin Mode toggle/drawer**
   - Hide clear/restore by default
   - Distinct styling and explicit warnings
6. **Separate action groupings**
   - Read-only actions vs Indexing vs Admin
7. **Search semantics copy + UI cleanup**
   - Rename buttons, improve placeholders, clarify what search does

### P1 (strongly recommended)
1. **Details drawer** with tabs: Tool Calls / Graph / Raw
2. **Tool calls list with filters** (tool name, error-only) and “jump to transcript”
3. **Session list badges & richer row preview** (classification + snippet)
4. **Message-level “raw JSON” expander** (not always visible)
5. **Keyboard shortcuts** (/, Esc, g then t for transcript, etc.)

### P2 (nice-to-have)
1. **Saved searches** (local storage)
2. **Advanced search DSL** help (operators, examples)
3. **Per-session export bundle** (metadata + tool calls + edges)
4. **Accessibility enhancements** (high-contrast theme, improved focus states)

---

## 9) Acceptance criteria

### Layout & navigation
- [ ] App uses a **left sessions sidebar + main transcript** as primary reading experience.
- [ ] Opening a session does not reset the current search query/filter state.
- [ ] A details panel is optional and does not crowd the transcript.

### Actor clarity
- [ ] Every transcript entry displays a **speaker badge** (human/agent/tool/system/unknown).
- [ ] Session header shows participant chips derived from session content.
- [ ] Every session in list displays classification: Human-led / Agent-internal / Mixed.
- [ ] Classification tooltip explains the rule used.

### Tool call readability
- [ ] Tool calls are **collapsed by default** and expandable.
- [ ] Transcript remains readable with tool calls present.
- [ ] A toggle exists to hide tool calls entirely.

### Safe operations & reduced confusion
- [ ] Destructive actions (clear/restore) are **hidden unless Admin Mode is enabled**.
- [ ] Admin Mode has strong visual cue and warning copy.
- [ ] Admin actions require typed confirmation (not only browser confirm).
- [ ] Indexing operations are separated from admin operations and labeled as non-destructive.

### Copy & affordances
- [ ] Buttons use explicit labels (avoid ambiguous “Rescan” without context).
- [ ] Tooltips (or helper text) explain impact for: rescan, reindex, clear, restore.

---

## 10) Proposed copy (labels + tooltips)

### Search & navigation
- Search placeholder: **“Search indexed text (FTS): message content, titles…”**
- Agent filter placeholder: **“Filter by agent (e.g., main, builder)”**
- Button: **“Search”** (tooltip: “Runs full-text search against the local index.”)

### Indexing mode
- Button: **“Rescan transcripts”**
  - Tooltip: “Scan disk for new/changed session files and refresh the index.”
- Button: **“Rebuild index”**
  - Tooltip: “Rebuild SQLite/FTS cache. Does not modify transcript files.”

### Read-only actions
- Button: **“Backup session”**
  - Tooltip: “Create a timestamped backup of this session.”
- Button: **“Backup agent”**
  - Tooltip: “Backup all sessions for this agent.”

### Admin mode (danger)
- Toggle: **“Admin Mode”**
  - Helper: “Enables destructive operations. Use with care.”
- Button: **“Clear session (delete transcript)”**
  - Tooltip: “Deletes the session JSONL on disk. This cannot be undone without a backup.”
- Button: **“Clear agent (delete all sessions)”**
  - Tooltip: “Deletes ALL session JSONL files for this agent on disk.”
- Button: **“Restore backup…”**
  - Tooltip: “Overwrites current files with the selected backup. Index will be refreshed.”

---

## 11) Risks & mitigations

1. **Misclassification of session type** (Human-led vs Mixed)
   - Mitigation: show tooltip with rule + allow “override label” locally (P2) or display “unknown” when uncertain.
2. **Over-hiding important ops** (operators can’t find restore/clear)
   - Mitigation: explicit Admin Mode toggle in top bar + hotkey; clear copy.
3. **Performance regressions** (rendering many messages/tool calls)
   - Mitigation: virtualization (P1/P2), collapsed tool calls by default.
4. **Inconsistent transcript schemas** across agents/versions
   - Mitigation: robust mapping rules + “unknown” bucket; raw JSON always accessible.
5. **User distrust of indexing operations**
   - Mitigation: clear separation (Indexing mode), copy that index is rebuildable cache.

---

## Appendix: Implementation notes (non-binding)

- Start by changing only the *presentation layer* while preserving current API endpoints.
- If new derived fields are needed (participants/classification), compute client-side first; migrate server-side later if beneficial.
- Keep current audit log behavior; just reposition it (visible in Admin mode by default).
