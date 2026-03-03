import { classifySession, deriveParticipants, deriveSpeakerType, extractThinkingSections, stripToolMarkers, isPureThinkingPayload } from './ui-model.js';

const PINS_KEY = 'ocsc:pins:v1';
const THINKING_PREFS_KEY = 'ocsc:thinking-prefs:v1';
const LAST_OPEN_SESSION_KEY = 'ocsc:last-open-session:v1';
const SESSION_SCROLLS_KEY = 'ocsc:session-scrolls:v1';
const RECENT_OPENS_KEY = 'ocsc:recent-opens:v1';
const SAVED_SEARCHES_KEY = 'ocsc:saved-searches:v1';
const TITLE_OVERRIDES_KEY = 'ocsc:title-overrides:v1';

const state = {
  current: null,
  currentMessages: [],
  currentToolCalls: [],
  currentGraph: { nodes: [], edges: [] },
  sessionSummaries: new Map(),
  sessionPreviewData: new Map(),
  previewSessionId: null,
  mode: 'readonly',
  theme: localStorage.getItem('oc-theme') || 'system',
  hideToolCalls: true,
  hideToolResults: true,
  expandedToolCalls: new Set(),
  hideThinking: true,
  collapseThinkingByDefault: true,
  expandedThinking: new Set(),
  detailsOpen: true,
  viewPanelOpen: false,
  detailsTab: 'toolcalls',
  sortBy: 'recent',
  groupBy: 'none',
  sourceFilter: 'all',
  pageLimit: 120,
  pageOffset: 0,
  hasMoreSessions: false,
  loadingSessions: false,
  renderNodeLimit: 500,
  pins: loadPins(),
  visibleSessionIds: [],
  visibleSessions: new Map(),
};

hydrateThinkingPrefs();

const el = (id) => document.getElementById(id);
const j = (v) => JSON.stringify(v, null, 2);

function loadPins() {
  try {
    const raw = localStorage.getItem(PINS_KEY);
    const arr = JSON.parse(raw || '[]');
    if (!Array.isArray(arr)) return new Set();
    return new Set(arr.map(String));
  } catch {
    return new Set();
  }
}

function savePins() {
  localStorage.setItem(PINS_KEY, JSON.stringify([...state.pins]));
}

function loadJsonObject(key) {
  try { return JSON.parse(localStorage.getItem(key) || '{}'); } catch { return {}; }
}

function loadJsonArray(key) {
  try {
    const parsed = JSON.parse(localStorage.getItem(key) || '[]');
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function getDisplayTitle(session) {
  const overrides = loadJsonObject(TITLE_OVERRIDES_KEY);
  return overrides[session?.id] || session?.title || session?.id || 'session';
}

function saveTitleOverride(sessionId, title) {
  const overrides = loadJsonObject(TITLE_OVERRIDES_KEY);
  if (!title) delete overrides[sessionId];
  else overrides[sessionId] = title;
  localStorage.setItem(TITLE_OVERRIDES_KEY, JSON.stringify(overrides));
}

function renderSavedSearches() {
  const sel = el('savedSearches');
  const items = loadJsonArray(SAVED_SEARCHES_KEY);
  sel.innerHTML = '<option value="">Saved searches…</option>' + items.map((s, i) => `<option value="${i}">${escapeHtml(s.name || `Search ${i + 1}`)}</option>`).join('');
}

function loadSessionScrolls() {
  try {
    return JSON.parse(localStorage.getItem(SESSION_SCROLLS_KEY) || '{}');
  } catch {
    return {};
  }
}

function saveSessionScroll(sessionId, top) {
  if (!sessionId) return;
  const bag = loadSessionScrolls();
  bag[sessionId] = top;
  localStorage.setItem(SESSION_SCROLLS_KEY, JSON.stringify(bag));
}

function getSessionScroll(sessionId) {
  const bag = loadSessionScrolls();
  return Number(bag[sessionId] || 0);
}

function formatRelativeTime(iso) {
  if (!iso) return '';
  const t = new Date(iso).getTime();
  if (Number.isNaN(t)) return String(iso);
  const diffMs = Date.now() - t;
  const min = Math.floor(diffMs / 60000);
  if (min < 1) return 'just now';
  if (min < 60) return `${min}m ago`;
  const hr = Math.floor(min / 60);
  if (hr < 24) return `${hr}h ago`;
  const d = Math.floor(hr / 24);
  return `${d}d ago`;
}

function loadRecentOpens() {
  return loadJsonObject(RECENT_OPENS_KEY);
}

function markRecentlyOpened(sessionId) {
  if (!sessionId) return;
  const bag = loadRecentOpens();
  bag[sessionId] = Date.now();
  localStorage.setItem(RECENT_OPENS_KEY, JSON.stringify(bag));
}

function hydrateThinkingPrefs() {
  try {
    const prefs = JSON.parse(localStorage.getItem(THINKING_PREFS_KEY) || '{}');
    if (typeof prefs.hideThinking === 'boolean') state.hideThinking = prefs.hideThinking;
    if (typeof prefs.collapseThinkingByDefault === 'boolean') state.collapseThinkingByDefault = prefs.collapseThinkingByDefault;
  } catch {
    // ignore
  }
}

function saveThinkingPrefs() {
  localStorage.setItem(THINKING_PREFS_KEY, JSON.stringify({
    hideThinking: state.hideThinking,
    collapseThinkingByDefault: state.collapseThinkingByDefault,
  }));
}

async function api(path, opts = {}) {
  const r = await fetch(`/api${path}`, {
    headers: { 'content-type': 'application/json' },
    ...opts,
  });
  if (!r.ok) throw new Error(await r.text());
  return r.json();
}

function setMode(mode) {
  state.mode = mode;
  document.body.dataset.mode = mode;
  [...document.querySelectorAll('.mode-btn')].forEach((btn) => btn.classList.toggle('active', btn.dataset.mode === mode));
  renderActions();
}

function setTheme(theme) {
  state.theme = theme;
  document.body.dataset.theme = theme;
  localStorage.setItem('oc-theme', theme);
  [...document.querySelectorAll('.theme-btn')].forEach((btn) => btn.classList.toggle('active', btn.dataset.theme === theme));
}

function renderOps(obj) {
  el('opsLog').textContent = j(obj);
}

function renderCoverage(data) {
  if (!data) return;
  const totalGap = Math.max(0, data.gaps.transcripts) + Math.max(0, data.gaps.memory) + Math.max(0, data.gaps.logs) + Math.max(0, data.gaps.archives);
  el('coverageCard').innerHTML = `
    <div><strong>Coverage</strong></div>
    <div>Transcripts: ${data.indexed.transcripts}/${data.discovered.transcripts}</div>
    <div>Memory: ${data.indexed.memory}/${data.discovered.memory}</div>
    <div>Logs: ${data.indexed.logs}/${data.discovered.logs}</div>
    <div>Archives: ${data.indexed.archives}/${data.discovered.archives}</div>
    ${totalGap > 0 ? `<div class="warning">Coverage warning: ${totalGap} discovered files are not indexed yet. Run Rescan/Rebuild.</div>` : ''}
  `;
}

async function typedConfirm(label, value) {
  const typed = prompt(`${label}\n\nType exactly: ${value}`);
  return typed === value;
}

function renderActions() {
  const safe = el('actionsSafe');
  const index = el('actionsIndexing');
  const admin = el('actionsAdmin');
  safe.hidden = state.mode !== 'readonly';
  index.hidden = state.mode !== 'indexing';
  admin.hidden = state.mode !== 'admin';

  const restoreArchiveBtn = el('restoreFromArchive');
  if (restoreArchiveBtn) {
    restoreArchiveBtn.hidden = state.current?.agent_name !== 'archive';
  }
}

function renderViewPanel() {
  const panel = el('viewPanel');
  const toggle = el('toggleViewPanel');
  panel.hidden = !state.viewPanelOpen;
  toggle?.setAttribute('aria-expanded', state.viewPanelOpen ? 'true' : 'false');
}

function speakerBadge(type) {
  const map = {
    human: 'Human',
    agent: 'Agent',
    tool: 'Tool',
    toolresult: 'toolResult',
    system: 'System',
    unknown: 'Unknown',
  };
  return `<span class="badge badge-${type}">${map[type] || 'Unknown'}</span>`;
}

function toolCallById(id) {
  return state.currentToolCalls.filter((t) => t.message_id === id);
}

function parseJson(str) {
  if (!str) return null;
  try { return JSON.parse(str); } catch { return str; }
}

function escapeHtml(s) {
  return String(s)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;');
}


function renderMessages() {
  const toolMessageIds = new Set(state.currentToolCalls.map((t) => t.message_id).filter(Boolean));
  const html = state.currentMessages.map((m, idx) => {
    const speakerType = deriveSpeakerType(m, toolMessageIds);
    const calls = toolCallById(m.message_id);

    if (state.hideToolCalls && speakerType === 'tool') {
      return '';
    }
    if (state.hideToolResults && speakerType === 'toolresult') {
      return '';
    }

    const { thinkingChunks, visibleText } = extractThinkingSections(m.content_json, m.content_text || '');
    const textWithoutToolMarkers = state.hideToolCalls ? stripToolMarkers(visibleText) : visibleText;

    const bodyText = textWithoutToolMarkers;

    const msgKeyBase = m.message_id || `row-${idx}`;

    const callBlocks = (state.hideToolCalls || calls.length === 0)
      ? ''
      : calls.map((t, tIdx) => {
        const key = `${msgKeyBase}:tool:${t.id || tIdx}`;
        const expanded = state.expandedToolCalls.has(key);
        const title = t.tool_name || 'unknown-tool';
        const status = t.result_json ? 'result' : 'call';
        return `
          <div class="tool-card ${expanded ? 'expanded' : ''}" data-tool-key="${key}">
            <button class="tool-card-head" data-tool-toggle="${key}">
              <span>Tool call: ${title}</span>
              <span class="subtle">${status} ${t.ts ? `· ${t.ts}` : ''}</span>
            </button>
            ${expanded ? `<pre>${j({ arguments: parseJson(t.arguments_json), result: parseJson(t.result_json), raw: parseJson(t.raw_json) })}</pre>` : ''}
          </div>
        `;
      }).join('');

    const thinkingBlocks = state.hideThinking || thinkingChunks.length === 0
      ? ''
      : thinkingChunks.map((chunk, tIdx) => {
        const key = `${msgKeyBase}:thinking:${tIdx}`;
        const expanded = state.expandedThinking.has(key) || !state.collapseThinkingByDefault;
        return `
          <div class="tool-card thinking-card ${expanded ? 'expanded' : ''}" data-thinking-key="${key}">
            <button class="tool-card-head" data-thinking-toggle="${key}">
              <span>Thinking</span>
              <span class="subtle">${expanded ? 'expanded' : 'collapsed'}</span>
            </button>
            ${expanded ? `<pre>${escapeHtml(chunk)}</pre>` : ''}
          </div>
        `;
      }).join('');

    if (state.hideThinking && isPureThinkingPayload(m.content_text || '') && !callBlocks) {
      return '';
    }

    return `
      <article class="msg msg-${speakerType}" id="msg-${idx}">
        <div class="msg-head">
          ${speakerBadge(speakerType)}
          <span class="subtle">${m.role || 'n/a'} · ${m.ts || ''} · ${m.message_id || ''}</span>
        </div>
        <pre class="msg-body">${escapeHtml(bodyText || '')}</pre>
        ${thinkingBlocks}
        ${callBlocks}
      </article>
    `;
  }).join('');
  el('messages').innerHTML = html || '<p class="subtle">No messages found.</p>';
}

function toolCallHasError(toolCall) {
  const parsed = parseJson(toolCall?.result_json);
  if (!parsed) return false;
  if (typeof parsed === 'string') return /error|failed|exception/i.test(parsed);
  if (typeof parsed === 'object') {
    return Boolean(parsed.error || parsed.err || parsed.exception || parsed.status === 'error' || parsed.ok === false);
  }
  return false;
}

function buildTimelineRows() {
  const rows = [];
  state.currentMessages.forEach((m, idx) => {
    const role = String(m.role || '').toLowerCase();
    const txt = String(m.content_text || '');
    if (role === 'user') rows.push({ label: 'User turn', ts: m.ts, msgId: m.message_id, idx });
    if (role === 'assistant') rows.push({ label: 'Assistant turn', ts: m.ts, msgId: m.message_id, idx });
    if (/error|failed|exception/i.test(txt)) rows.push({ label: 'Potential error', ts: m.ts, msgId: m.message_id, idx });
  });

  state.currentToolCalls.forEach((t) => {
    rows.push({
      label: toolCallHasError(t) ? `Tool error: ${t.tool_name || 'unknown'}` : `Tool: ${t.tool_name || 'unknown'}`,
      ts: t.ts,
      msgId: t.message_id,
      idx: state.currentMessages.findIndex((m) => m.message_id === t.message_id),
    });
  });

  rows.sort((a, b) => String(a.ts || '').localeCompare(String(b.ts || '')));
  return rows;
}

function renderDetails() {
  const panel = el('detailsPanel');
  panel.hidden = !state.detailsOpen;
  [...document.querySelectorAll('.details-tab')].forEach((btn) => btn.classList.toggle('active', btn.dataset.tab === state.detailsTab));

  if (state.detailsTab === 'toolcalls') {
    const rows = state.currentToolCalls.map((t) => {
      const hasError = toolCallHasError(t);
      return `<li data-tool-row data-tool-name="${escapeHtml(String(t.tool_name || 'unknown').toLowerCase())}" data-has-error="${hasError ? '1' : '0'}"><button class="link-btn" data-jump-msg="${t.message_id || ''}">${t.tool_name || 'unknown'} · ${t.ts || ''}${hasError ? ' · error' : ''}</button></li>`;
    }).join('');
    el('detailsContent').innerHTML = `
      <div class="details-filter-row">
        <input id="toolFilter" placeholder="Filter tool name..." />
        <label class="subtle"><input id="toolErrorOnly" type="checkbox" /> errors only</label>
      </div>
      <ul>${rows || '<li class="subtle">No tool calls.</li>'}</ul>
    `;
  } else if (state.detailsTab === 'timeline') {
    const rows = buildTimelineRows().map((r) => `<li><button class="link-btn" data-jump-msg="${r.msgId || ''}">${escapeHtml(r.label)} · ${escapeHtml(r.ts || '')}</button></li>`).join('');
    el('detailsContent').innerHTML = `<ul>${rows || '<li class="subtle">No timeline markers.</li>'}</ul>`;
  } else if (state.detailsTab === 'graph') {
    const edgeRows = state.currentGraph.edges.map((e) => `${e.parent_id || 'root'} → ${e.child_id}`).join('\n');
    el('detailsContent').innerHTML = `<pre>${escapeHtml(edgeRows || 'No edges found')}</pre>`;
  } else {
    el('detailsContent').innerHTML = `<pre>${escapeHtml(j(state.current || {}))}</pre>`;
  }
}

function deriveUsageSummary(messages = []) {
  let inTokens = 0;
  let outTokens = 0;
  let seenUsage = 0;

  for (const m of messages) {
    const raw = parseJson(m.raw_json);
    const usage = raw?.usage || raw?.message?.usage || raw?.response?.usage || null;
    if (!usage || typeof usage !== 'object') continue;
    seenUsage += 1;
    inTokens += Number(usage.input_tokens || usage.prompt_tokens || usage.promptTokens || 0);
    outTokens += Number(usage.output_tokens || usage.completion_tokens || usage.completionTokens || 0);
  }

  const total = inTokens + outTokens;
  return { seenUsage, inTokens, outTokens, total };
}

function renderHeader() {
  if (!state.current) {
    el('sessionMeta').innerHTML = `
      <h2>No session selected</h2>
      <p class="subtle">Click once on a session to preview it in the sidebar, then use <strong>Open</strong> to load the full transcript.</p>
    `;
    el('sessionTitleEditor').hidden = true;
    return;
  }
  const participants = deriveParticipants(state.currentMessages, state.current);
  const classification = classifySession(state.currentMessages);
  const usage = deriveUsageSummary(state.currentMessages);
  const chips = participants.map((p) => `<span class="chip">${p}</span>`).join('');
  el('sessionMeta').innerHTML = `
    <h2>${getDisplayTitle(state.current)}</h2>
    <div class="subtle">${state.current.id}</div>
    <div class="chips">${chips}</div>
    <div class="chips">
      <span class="chip chip-class" title="Derived from speaker roles and timeline heuristics">${classification}</span>
      <span class="chip" title="Messages in this session">msgs:${state.currentMessages.length}</span>
      <span class="chip" title="Tool calls in this session">tools:${state.currentToolCalls.length}</span>
      <span class="chip" title="Token usage from message metadata when available">tokens:${usage.total || 0}</span>
    </div>
  `;
  el('sessionTitleEditor').hidden = false;
  el('sessionTitleInput').value = getDisplayTitle(state.current);
}

async function loadBackups() {
  const { backups } = await api('/backups');
  const sel = el('backupSelect');
  sel.innerHTML = backups.map((b) => `<option value="${b.id}">${b.id} (${b.scope})</option>`).join('');
}

async function loadCoverage() {
  const data = await api('/index/coverage');
  renderCoverage(data);
}

async function fetchSummary(sessionId) {
  if (state.sessionSummaries.has(sessionId)) return state.sessionSummaries.get(sessionId);
  const { messages } = await api(`/sessions/${sessionId}/messages`);
  const summary = {
    classification: classifySession(messages),
    participants: deriveParticipants(messages, {}),
  };
  state.sessionSummaries.set(sessionId, summary);
  return summary;
}

async function fetchPreviewData(session) {
  if (state.sessionPreviewData.has(session.id)) return state.sessionPreviewData.get(session.id);
  const { messages } = await api(`/sessions/${session.id}/messages`);
  const preview = {
    participants: deriveParticipants(messages, session),
    classification: classifySession(messages),
    firstSnippet: String(messages.find((m) => (m.content_text || '').trim())?.content_text || '').slice(0, 180),
    lastSnippet: String([...messages].reverse().find((m) => (m.content_text || '').trim())?.content_text || '').slice(0, 180),
  };
  state.sessionPreviewData.set(session.id, preview);
  state.sessionSummaries.set(session.id, {
    classification: preview.classification,
    participants: preview.participants,
  });
  return preview;
}

function classRank(name) {
  const order = ['Human-led', 'Mixed', 'Agent-internal'];
  const idx = order.indexOf(name);
  return idx === -1 ? 99 : idx;
}

function byRecentDesc(a, b) {
  return String(b.last_message_at || '').localeCompare(String(a.last_message_at || ''));
}

function byTitleAsc(a, b) {
  return String(a.title || a.id || '').localeCompare(String(b.title || b.id || ''));
}

function byMessageCountDesc(a, b) {
  return Number(b.message_count || 0) - Number(a.message_count || 0);
}

async function loadSessions({ append = false } = {}) {
  if (state.loadingSessions) return;
  state.loadingSessions = true;

  try {
    const q = el('q').value;
    const agent = el('agent').value;
    const source = state.sourceFilter;
    const data = await api(`/sessions?q=${encodeURIComponent(q)}&agent=${encodeURIComponent(agent)}&source=${encodeURIComponent(source)}&limit=${state.pageLimit}&offset=${state.pageOffset}`);
    const ul = el('sessionList');
    if (!append) ul.innerHTML = '';

    const enriched = data.sessions.map((s) => ({
      session: s,
      summary: state.sessionSummaries.get(s.id) || { classification: 'Unknown', participants: [] },
    }));

    const classAware = state.sortBy === 'class' || state.groupBy === 'class';
    if (classAware) {
      const toHydrate = enriched
        .filter((x) => !state.sessionSummaries.has(x.session.id))
        .slice(0, 40);
      await Promise.all(toHydrate.map(async (x) => {
        try {
          const summary = await fetchSummary(x.session.id);
          x.summary = summary;
        } catch {
          x.summary = { classification: 'Unknown', participants: [] };
        }
      }));
    }

    enriched.sort((a, b) => {
    if (state.sortBy === 'class') {
      const rank = classRank(a.summary.classification) - classRank(b.summary.classification);
      if (rank !== 0) return rank;
      return byRecentDesc(a.session, b.session);
    }
    if (state.sortBy === 'opened') {
      const opened = loadRecentOpens();
      const ao = Number(opened[a.session.id] || 0);
      const bo = Number(opened[b.session.id] || 0);
      if (bo !== ao) return bo - ao;
      return byRecentDesc(a.session, b.session);
    }
    if (state.sortBy === 'title') return byTitleAsc(a.session, b.session);
    if (state.sortBy === 'messages') {
      const c = byMessageCountDesc(a.session, b.session);
      if (c !== 0) return c;
      return byRecentDesc(a.session, b.session);
    }
    return byRecentDesc(a.session, b.session);
  });

    state.hasMoreSessions = Boolean(data.hasMore);
    updateLoadMoreButton();

    const pinned = enriched.filter((x) => state.pins.has(x.session.id));
    const unpinned = enriched.filter((x) => !state.pins.has(x.session.id));
    state.visibleSessionIds = [...pinned.map((x) => x.session.id), ...unpinned.map((x) => x.session.id)];
    state.visibleSessions = new Map(enriched.map((x) => [x.session.id, x.session]));

    const nodes = [];

    if (pinned.length) {
      const hdr = document.createElement('li');
      hdr.className = 'session-group';
      hdr.textContent = 'Pinned';
      nodes.push(hdr);
      for (const item of pinned) nodes.push(renderSessionItem(item.session, item.summary, true));
    }

    if (state.groupBy === 'class') {
      const groups = ['Human-led', 'Mixed', 'Agent-internal', 'Unknown'];
      for (const group of groups) {
        const items = unpinned.filter((x) => x.summary.classification === group);
        if (!items.length) continue;
        const hdr = document.createElement('li');
        hdr.className = 'session-group';
        hdr.textContent = group;
        nodes.push(hdr);
        for (const item of items) nodes.push(renderSessionItem(item.session, item.summary));
      }
    } else if (state.groupBy === 'agent') {
      const groups = [...new Set(unpinned.map((x) => x.session.agent_name || 'unknown'))].sort((a, b) => String(a).localeCompare(String(b)));
      for (const group of groups) {
        const items = unpinned.filter((x) => (x.session.agent_name || 'unknown') === group);
        if (!items.length) continue;
        const hdr = document.createElement('li');
        hdr.className = 'session-group';
        hdr.textContent = `agent:${group}`;
        nodes.push(hdr);
        for (const item of items) nodes.push(renderSessionItem(item.session, item.summary));
      }
    } else if (unpinned.length) {
      const hdr = document.createElement('li');
      hdr.className = 'session-group';
      hdr.textContent = 'Sessions';
      nodes.push(hdr);
      for (const item of unpinned) nodes.push(renderSessionItem(item.session, item.summary));
    }

    const withinLimit = nodes.slice(0, state.renderNodeLimit);
    const clipped = nodes.length - withinLimit.length;
    await appendNodesChunked(ul, withinLimit);

    if (clipped > 0) {
      const more = document.createElement('li');
      more.className = 'session-group';
      more.innerHTML = `<button class="btn btn-secondary" data-render-more>Render ${clipped} more rows</button>`;
      ul.appendChild(more);
    }
  } catch (error) {
    console.error('loadSessions failed', error);
    renderOps({ error: 'load_sessions_failed', details: String(error?.message || error) });
  } finally {
    state.loadingSessions = false;
  }
}

function updateLoadMoreButton() {
  const btn = el('btnLoadMore');
  if (!btn) return;
  btn.hidden = !state.hasMoreSessions;
}

async function appendNodesChunked(parent, nodes, chunkSize = 80) {
  let i = 0;
  while (i < nodes.length) {
    const frag = document.createDocumentFragment();
    for (let c = 0; c < chunkSize && i < nodes.length; c += 1, i += 1) {
      frag.appendChild(nodes[i]);
    }
    parent.appendChild(frag);
    await new Promise((resolve) => requestAnimationFrame(() => resolve()));
  }
}

function renderSessionItem(s, summary, pinned = false) {
  const li = document.createElement('li');
  const isPreviewOpen = state.previewSessionId === s.id;
  li.className = 'session' + (state.current?.id === s.id ? ' active' : '') + (isPreviewOpen ? ' preview-open' : '');

  const pinClass = pinned ? 'pin active' : 'pin';
  const star = pinned ? '★' : '☆';
  const previewData = state.sessionPreviewData.get(s.id);
  const previewHtml = isPreviewOpen
    ? `<div class="session-preview">
        ${previewData ? `
          <div class="chips">${(previewData.participants || []).map((p) => `<span class="chip">${escapeHtml(p)}</span>`).join('')}</div>
          <div class="chips"><span class="chip chip-class">${escapeHtml(previewData.classification || 'Unknown')}</span></div>
          <div class="subtle">Last activity: ${escapeHtml(s.last_message_at || 'n/a')}</div>
          <div class="subtle preview-line"><strong>First:</strong> ${escapeHtml(previewData.firstSnippet || 'n/a')}</div>
          <div class="subtle preview-line"><strong>Last:</strong> ${escapeHtml(previewData.lastSnippet || 'n/a')}</div>
        ` : '<div class="subtle">Loading preview…</div>'}
        <div class="buttons-row preview-actions">
          <button class="btn btn-primary" data-open-session="${s.id}">Open</button>
        </div>
      </div>`
    : '';

  const source = (s.agent_name === 'memory') ? 'memory' : (s.agent_name === 'logs' ? 'logs' : (s.agent_name === 'archive' ? 'archive' : 'transcript'));
  li.innerHTML = `
    <div class="session-row-head">
      <button class="pin-btn ${pinClass}" data-pin-session="${s.id}" title="${pinned ? 'Unpin session' : 'Pin session'}">${star}</button>
      <div class="session-main">
        <div><strong>${escapeHtml(getDisplayTitle(s))}</strong></div>
        <div class="subtle" title="${escapeHtml(s.last_message_at || '')}">${escapeHtml(s.agent_name || 'unknown')} · ${escapeHtml(formatRelativeTime(s.last_message_at) || s.last_message_at || '')} · m:${Number(s.message_count || 0)} · t:${Number(s.tool_call_count || 0)}</div>
      </div>
    </div>
    <div class="chips"><span class="chip chip-class" title="Derived from speaker roles">${escapeHtml(summary.classification || 'Unknown')}</span><span class="chip">${source}</span></div>
    ${previewHtml}
  `;

  li.onclick = async (ev) => {
    if (ev.target.closest('[data-pin-session]') || ev.target.closest('[data-open-session]')) return;
    if (state.previewSessionId === s.id) {
      state.previewSessionId = null;
      await loadSessions();
      return;
    }
    state.previewSessionId = s.id;
    loadSessions();
    await fetchPreviewData(s);
    await loadSessions();
  };

  li.ondblclick = () => openSession(s.id);

  return li;
}

async function openSession(id) {
  state.current = (await api(`/sessions/${id}`)).session;
  state.currentMessages = (await api(`/sessions/${id}/messages`)).messages;
  state.currentToolCalls = (await api(`/sessions/${id}/toolcalls`)).toolCalls;
  state.currentGraph = await api(`/sessions/${id}/graph`);
  state.sessionSummaries.set(id, {
    classification: classifySession(state.currentMessages),
    participants: deriveParticipants(state.currentMessages, state.current),
  });

  localStorage.setItem(LAST_OPEN_SESSION_KEY, id);
  markRecentlyOpened(id);
  renderHeader();
  renderMessages();
  renderDetails();
  renderActions();

  const contentPane = el('messages')?.closest('.content');
  if (contentPane) contentPane.scrollTop = getSessionScroll(id);

  await loadSessions();
}

function resetPaging() {
  state.pageOffset = 0;
  state.renderNodeLimit = 500;
}

el('btnSearch').onclick = () => {
  resetPaging();
  loadSessions();
};
el('q').addEventListener('keydown', (ev) => {
  if (ev.key === 'Enter') {
    resetPaging();
    loadSessions();
  }
});
el('agent').addEventListener('keydown', (ev) => {
  if (ev.key === 'Enter') {
    resetPaging();
    loadSessions();
  }
});
el('sortBy').onchange = (ev) => {
  state.sortBy = ev.target.value;
  resetPaging();
  loadSessions();
};
el('groupBy').onchange = (ev) => {
  state.groupBy = ev.target.value;
  resetPaging();
  loadSessions();
};
el('sourceFilter').onchange = (ev) => {
  state.sourceFilter = ev.target.value;
  resetPaging();
  loadSessions();
};

el('btnSaveSearch').onclick = () => {
  const name = prompt('Name this search preset:');
  if (!name) return;
  const items = loadJsonArray(SAVED_SEARCHES_KEY);
  items.push({ name, q: el('q').value, agent: el('agent').value, source: state.sourceFilter });
  localStorage.setItem(SAVED_SEARCHES_KEY, JSON.stringify(items));
  renderSavedSearches();
};

el('savedSearches').onchange = () => {
  const idx = Number(el('savedSearches').value);
  const items = loadJsonArray(SAVED_SEARCHES_KEY);
  const picked = items[idx];
  if (!picked) return;
  el('q').value = picked.q || '';
  el('agent').value = picked.agent || '';
  state.sourceFilter = picked.source || 'all';
  el('sourceFilter').value = state.sourceFilter;
  resetPaging();
  loadSessions();
};

el('btnDeleteSearch').onclick = () => {
  const idx = Number(el('savedSearches').value);
  if (!Number.isFinite(idx)) return;
  const items = loadJsonArray(SAVED_SEARCHES_KEY);
  if (!items[idx]) return;
  items.splice(idx, 1);
  localStorage.setItem(SAVED_SEARCHES_KEY, JSON.stringify(items));
  renderSavedSearches();
};

el('btnSaveTitle').onclick = async () => {
  if (!state.current) return;
  saveTitleOverride(state.current.id, el('sessionTitleInput').value.trim());
  renderHeader();
  await loadSessions();
};

el('btnResetTitle').onclick = async () => {
  if (!state.current) return;
  saveTitleOverride(state.current.id, '');
  renderHeader();
  await loadSessions();
};
el('btnLoadMore').onclick = async () => {
  state.pageLimit += 120;
  resetPaging();
  await loadSessions();
};

el('btnRescan').onclick = async () => {
  if (!(await typedConfirm('Rescan transcripts and refresh index cache?', 'RESCAN'))) return;
  renderOps(await api('/index/rescan', { method: 'POST' }));
  state.sessionSummaries.clear();
  state.sessionPreviewData.clear();
  await loadSessions();
  await loadBackups();
  await loadCoverage();
};
el('btnReindex').onclick = async () => {
  if (!(await typedConfirm('Rebuild index from transcript files?', 'REINDEX'))) return;
  renderOps(await api('/index/reindex', { method: 'POST' }));
  state.sessionSummaries.clear();
  state.sessionPreviewData.clear();
  await loadSessions();
  await loadCoverage();
};

el('btnArchiveSnapshot').onclick = async () => {
  if (!(await typedConfirm('Snapshot current live sessions into archives?', 'ARCHIVE'))) return;
  renderOps(await api('/actions/archive/sessions', { method: 'POST' }));
  await api('/index/rescan', { method: 'POST' });
  await loadSessions();
  await loadCoverage();
};

el('backupSession').onclick = async () => {
  if (!state.current) return alert('Select a session first');
  if (!(await typedConfirm(`Backup session ${state.current.id}?`, `BACKUP ${state.current.id}`))) return;
  renderOps(await api(`/actions/backup/session/${state.current.id}`, { method: 'POST' }));
  await loadBackups();
};
el('backupAgent').onclick = async () => {
  const agent = state.current?.agent_name || prompt('Agent name to backup:');
  if (!agent) return;
  if (!(await typedConfirm(`Backup all sessions for agent ${agent}?`, `BACKUP ${agent}`))) return;
  renderOps(await api(`/actions/backup/agent/${agent}`, { method: 'POST' }));
  await loadBackups();
};

el('restoreFromArchive').onclick = async () => {
  if (!state.current || state.current.agent_name !== 'archive') return alert('Open an archive session first');
  if (!(await typedConfirm(`Restore archive session ${state.current.id} to active agents?`, 'RESTORE ARCHIVE'))) return;
  renderOps(await api(`/actions/archive/restore/${encodeURIComponent(state.current.id)}`, { method: 'POST' }));
  await api('/index/rescan', { method: 'POST' });
  await loadSessions();
  await loadCoverage();
};

el('clearSession').onclick = async () => {
  if (!state.current) return alert('Select a session first');
  if (!(await typedConfirm(`Delete transcript for ${state.current.id}?`, `CLEAR ${state.current.id}`))) return;
  renderOps(await api(`/actions/clear/session/${state.current.id}`, { method: 'POST', body: JSON.stringify({ confirm: 'CONFIRM' }) }));
  await api('/index/rescan', { method: 'POST' });
  state.current = null;
  state.currentMessages = [];
  state.currentToolCalls = [];
  await loadSessions();
  renderHeader();
  renderMessages();
  renderDetails();
};
el('clearAgent').onclick = async () => {
  const agent = state.current?.agent_name || prompt('Agent name to clear:');
  if (!agent) return;
  if (!(await typedConfirm(`Delete ALL sessions for agent ${agent}?`, `CLEAR ${agent}`))) return;
  renderOps(await api(`/actions/clear/agent/${agent}`, { method: 'POST', body: JSON.stringify({ confirm: 'CONFIRM' }) }));
  await api('/index/rescan', { method: 'POST' });
  state.current = null;
  state.currentMessages = [];
  state.currentToolCalls = [];
  await loadSessions();
  renderHeader();
  renderMessages();
  renderDetails();
};
el('restoreBackup').onclick = async () => {
  const id = el('backupSelect').value;
  if (!id) return;
  if (!(await typedConfirm(`Restore backup ${id}?`, `RESTORE ${id}`))) return;
  renderOps(await api(`/actions/restore/${id}`, { method: 'POST', body: JSON.stringify({ confirm: 'CONFIRM' }) }));
  await api('/index/rescan', { method: 'POST' });
  state.sessionSummaries.clear();
  state.sessionPreviewData.clear();
  await loadSessions();
};

el('toggleTools').onchange = (e) => {
  state.hideToolCalls = e.target.checked;
  renderMessages();
};

el('toggleToolResults').onchange = (e) => {
  state.hideToolResults = e.target.checked;
  renderMessages();
};

el('toggleThinking').onchange = (e) => {
  state.hideThinking = e.target.checked;
  saveThinkingPrefs();
  renderMessages();
};

el('toggleThinkingCollapsed').onchange = (e) => {
  state.collapseThinkingByDefault = e.target.checked;
  saveThinkingPrefs();
  renderMessages();
};

el('toggleViewPanel').onclick = () => {
  state.viewPanelOpen = !state.viewPanelOpen;
  renderViewPanel();
};

el('btnCleanView').onclick = () => {
  state.hideToolCalls = true;
  state.hideToolResults = true;
  state.hideThinking = true;
  state.collapseThinkingByDefault = true;

  el('toggleTools').checked = true;
  el('toggleToolResults').checked = true;
  el('toggleThinking').checked = true;
  el('toggleThinkingCollapsed').checked = true;

  saveThinkingPrefs();
  renderMessages();
};

el('btnResetView').onclick = () => {
  state.hideToolCalls = false;
  state.hideToolResults = false;
  state.hideThinking = false;
  state.collapseThinkingByDefault = false;

  el('toggleTools').checked = false;
  el('toggleToolResults').checked = false;
  el('toggleThinking').checked = false;
  el('toggleThinkingCollapsed').checked = false;

  saveThinkingPrefs();
  renderMessages();
};

el('presetClean').onclick = () => el('btnCleanView').click();
el('presetForensics').onclick = () => {
  state.hideToolCalls = false;
  state.hideToolResults = false;
  state.hideThinking = true;
  state.collapseThinkingByDefault = true;
  el('toggleTools').checked = false;
  el('toggleToolResults').checked = false;
  el('toggleThinking').checked = true;
  el('toggleThinkingCollapsed').checked = true;
  saveThinkingPrefs();
  renderMessages();
};
el('presetBalanced').onclick = () => {
  state.hideToolCalls = false;
  state.hideToolResults = true;
  state.hideThinking = true;
  state.collapseThinkingByDefault = true;
  el('toggleTools').checked = false;
  el('toggleToolResults').checked = true;
  el('toggleThinking').checked = true;
  el('toggleThinkingCollapsed').checked = true;
  saveThinkingPrefs();
  renderMessages();
};

el('toggleDetails').onclick = () => {
  state.detailsOpen = !state.detailsOpen;
  renderDetails();
};

document.querySelectorAll('.details-tab').forEach((btn) => {
  btn.onclick = () => {
    state.detailsTab = btn.dataset.tab;
    renderDetails();
  };
});

document.querySelectorAll('.mode-btn').forEach((btn) => {
  btn.onclick = () => setMode(btn.dataset.mode);
});

document.querySelectorAll('.theme-btn').forEach((btn) => {
  btn.onclick = () => setTheme(btn.dataset.theme);
});

el('messages').addEventListener('click', (ev) => {
  const t = ev.target.closest('[data-tool-toggle]');
  if (t) {
    const key = t.dataset.toolToggle;
    if (state.expandedToolCalls.has(key)) state.expandedToolCalls.delete(key);
    else state.expandedToolCalls.add(key);
    renderMessages();
    return;
  }

  const thinkingToggle = ev.target.closest('[data-thinking-toggle]');
  if (thinkingToggle) {
    const key = thinkingToggle.dataset.thinkingToggle;
    if (state.expandedThinking.has(key)) state.expandedThinking.delete(key);
    else state.expandedThinking.add(key);
    renderMessages();
    return;
  }

  const jmp = ev.target.closest('[data-jump-msg]');
  if (jmp) {
    const msgId = jmp.dataset.jumpMsg;
    const idx = state.currentMessages.findIndex((m) => m.message_id === msgId);
    if (idx >= 0) document.getElementById(`msg-${idx}`)?.scrollIntoView({ behavior: 'smooth', block: 'center' });
  }
});

function applyToolFilters() {
  const filter = String(el('toolFilter')?.value || '').trim().toLowerCase();
  const errorOnly = Boolean(el('toolErrorOnly')?.checked);
  document.querySelectorAll('[data-tool-row]').forEach((row) => {
    const name = row.dataset.toolName || '';
    const hasError = row.dataset.hasError === '1';
    const show = (!filter || name.includes(filter)) && (!errorOnly || hasError);
    row.hidden = !show;
  });
}

el('detailsContent').addEventListener('click', (ev) => {
  const jmp = ev.target.closest('[data-jump-msg]');
  if (jmp) {
    const msgId = jmp.dataset.jumpMsg;
    const idx = state.currentMessages.findIndex((m) => m.message_id === msgId);
    if (idx >= 0) document.getElementById(`msg-${idx}`)?.scrollIntoView({ behavior: 'smooth', block: 'center' });
  }
});

el('detailsContent').addEventListener('input', (ev) => {
  if (ev.target.id === 'toolFilter') applyToolFilters();
});

el('detailsContent').addEventListener('change', (ev) => {
  if (ev.target.id === 'toolErrorOnly') applyToolFilters();
});

el('sessionList').addEventListener('click', async (ev) => {
  const renderMore = ev.target.closest('[data-render-more]');
  if (renderMore) {
    state.renderNodeLimit += 400;
    await loadSessions();
    return;
  }

  const pin = ev.target.closest('[data-pin-session]');
  if (pin) {
    const id = pin.dataset.pinSession;
    if (!id) return;
    if (state.pins.has(id)) state.pins.delete(id);
    else state.pins.add(id);
    savePins();
    await loadSessions();
    return;
  }

  const open = ev.target.closest('[data-open-session]');
  if (open) {
    const id = open.dataset.openSession;
    if (!id) return;
    await openSession(id);
  }
});

function setupScrollFade() {
  const contentPane = el('messages')?.closest('.content');
  const nodes = [document.documentElement, document.body, el('sessionList')?.closest('.sidebar'), contentPane].filter(Boolean);
  const timers = new Map();
  for (const node of nodes) {
    node.addEventListener('scroll', () => {
      node.classList.add('is-scrolling');
      clearTimeout(timers.get(node));
      timers.set(node, setTimeout(() => node.classList.remove('is-scrolling'), 700));

      if (contentPane && node === contentPane && state.current?.id) {
        saveSessionScroll(state.current.id, contentPane.scrollTop);
      }
    }, { passive: true });
  }

  window.addEventListener('scroll', () => {
    document.documentElement.classList.add('is-scrolling');
    document.body.classList.add('is-scrolling');
    clearTimeout(timers.get(document.documentElement));
    clearTimeout(timers.get(document.body));
    timers.set(document.documentElement, setTimeout(() => document.documentElement.classList.remove('is-scrolling'), 700));
    timers.set(document.body, setTimeout(() => document.body.classList.remove('is-scrolling'), 700));
  }, { passive: true });
}

function setupSidebarInfiniteScroll() {
  const sidebar = el('sessionList')?.closest('.sidebar');
  if (!sidebar) return;
  sidebar.addEventListener('scroll', async () => {
    if (!state.hasMoreSessions || state.loadingSessions) return;
    const nearBottom = sidebar.scrollTop + sidebar.clientHeight >= sidebar.scrollHeight - 80;
    if (!nearBottom) return;
    state.pageLimit += 120;
    resetPaging();
    await loadSessions();
  }, { passive: true });
}

function setupKeyboardShortcuts() {
  document.addEventListener('keydown', async (ev) => {
    const targetTag = String(ev.target?.tagName || '').toLowerCase();
    const inTextInput = ['input', 'textarea', 'select'].includes(targetTag) || ev.target?.isContentEditable;

    if (ev.key === '/' && !inTextInput) {
      ev.preventDefault();
      el('q')?.focus();
      return;
    }

    if (inTextInput) return;

    if (ev.key.toLowerCase() === 'p') {
      const id = state.previewSessionId || state.current?.id;
      if (!id) return;
      if (state.pins.has(id)) state.pins.delete(id);
      else state.pins.add(id);
      savePins();
      await loadSessions();
      return;
    }

    if (ev.key === 'ArrowDown' || ev.key === 'ArrowUp') {
      if (!state.visibleSessionIds.length) return;
      ev.preventDefault();
      const currentIndex = Math.max(0, state.visibleSessionIds.indexOf(state.previewSessionId || state.current?.id));
      const nextIndex = ev.key === 'ArrowDown'
        ? Math.min(state.visibleSessionIds.length - 1, currentIndex + 1)
        : Math.max(0, currentIndex - 1);
      state.previewSessionId = state.visibleSessionIds[nextIndex];
      await loadSessions();
      const summary = state.sessionSummaries.get(state.previewSessionId);
      const session = state.visibleSessions.get(state.previewSessionId);
      if (session && !summary) {
        await fetchPreviewData(session);
        await loadSessions();
      }
      return;
    }

    if (ev.key === 'Enter') {
      if (!state.previewSessionId) return;
      ev.preventDefault();
      await openSession(state.previewSessionId);
    }
  });
}

setMode('readonly');
setTheme(['light', 'dark', 'system'].includes(state.theme) ? state.theme : 'system');
el('sourceFilter').value = state.sourceFilter;
renderSavedSearches();
el('sortBy').value = state.sortBy;
el('groupBy').value = state.groupBy;
el('toggleTools').checked = state.hideToolCalls;
el('toggleToolResults').checked = state.hideToolResults;
el('toggleThinking').checked = state.hideThinking;
el('toggleThinkingCollapsed').checked = state.collapseThinkingByDefault;
await loadSessions();
await loadBackups();
await loadCoverage();

const lastOpen = localStorage.getItem(LAST_OPEN_SESSION_KEY);
if (lastOpen) {
  try {
    await openSession(lastOpen);
  } catch {
    // stale last-open session id; ignore
  }
}

renderHeader();
renderMessages();
renderDetails();
renderViewPanel();
setupScrollFade();
setupSidebarInfiniteScroll();
setupKeyboardShortcuts();