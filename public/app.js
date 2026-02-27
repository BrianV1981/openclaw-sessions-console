let current = null;

const el = (id) => document.getElementById(id);
const j = (v) => JSON.stringify(v, null, 2);

async function api(path, opts = {}) {
  const r = await fetch(`/api${path}`, {
    headers: { 'content-type': 'application/json' },
    ...opts,
  });
  if (!r.ok) throw new Error(await r.text());
  return r.json();
}

async function loadSessions() {
  const q = el('q').value;
  const agent = el('agent').value;
  const data = await api(`/sessions?q=${encodeURIComponent(q)}&agent=${encodeURIComponent(agent)}`);
  const ul = el('sessionList');
  ul.innerHTML = '';
  for (const s of data.sessions) {
    const li = document.createElement('li');
    li.className = 'session' + (current?.id === s.id ? ' active' : '');
    li.innerHTML = `<div><strong>${s.title || s.id}</strong></div><div>${s.agent_name} · ${s.last_message_at || ''}</div>`;
    li.onclick = () => selectSession(s.id);
    ul.appendChild(li);
  }
}

function renderOps(obj) {
  el('opsLog').textContent = j(obj);
}

async function loadBackups() {
  const { backups } = await api('/backups');
  const sel = el('backupSelect');
  sel.innerHTML = backups.map((b) => `<option value="${b.id}">${b.id} (${b.scope})</option>`).join('');
}

async function selectSession(id) {
  current = (await api(`/sessions/${id}`)).session;
  el('sessionMeta').innerHTML = `<h2>${current.title || current.id}</h2><pre>${j(current)}</pre>`;

  const { messages } = await api(`/sessions/${id}/messages`);
  el('messages').innerHTML = messages.map((m) => `<div class="msg"><div class="meta">${m.role || 'n/a'} · ${m.ts || ''} · ${m.message_id || ''}</div><pre>${m.content_text || ''}</pre></div>`).join('');

  const { toolCalls } = await api(`/sessions/${id}/toolcalls`);
  el('toolCalls').innerHTML = `<pre>${j(toolCalls)}</pre>`;

  const { nodes, edges } = await api(`/sessions/${id}/graph`);
  const edgeRows = edges.map((e) => `${e.parent_id || 'root'} -> ${e.child_id}`).join('\n');
  el('graph').innerHTML = `<div>${nodes.slice(0, 50).map((n) => `<span class="node">${n.message_id}</span>`).join('')}</div><pre>${edgeRows || 'No edges found'}</pre>`;

  await loadSessions();
}

el('btnSearch').onclick = () => loadSessions();
el('btnRescan').onclick = async () => { renderOps(await api('/index/rescan', { method: 'POST' })); await loadSessions(); await loadBackups(); };

el('backupSession').onclick = async () => {
  if (!current) return alert('Select a session first');
  renderOps(await api(`/actions/backup/session/${current.id}`, { method: 'POST' }));
  await loadBackups();
};
el('clearSession').onclick = async () => {
  if (!current) return alert('Select a session first');
  if (!confirm('Clear this session transcript file?')) return;
  renderOps(await api(`/actions/clear/session/${current.id}`, { method: 'POST', body: JSON.stringify({ confirm: 'CONFIRM' }) }));
  await api('/index/rescan', { method: 'POST' });
  current = null;
  await loadSessions();
};
el('backupAgent').onclick = async () => {
  const agent = current?.agent_name || prompt('Agent name to backup:');
  if (!agent) return;
  renderOps(await api(`/actions/backup/agent/${agent}`, { method: 'POST' }));
  await loadBackups();
};
el('clearAgent').onclick = async () => {
  const agent = current?.agent_name || prompt('Agent name to clear:');
  if (!agent) return;
  if (!confirm(`Delete ALL session jsonl files for agent ${agent}?`)) return;
  renderOps(await api(`/actions/clear/agent/${agent}`, { method: 'POST', body: JSON.stringify({ confirm: 'CONFIRM' }) }));
  await api('/index/rescan', { method: 'POST' });
  current = null;
  await loadSessions();
};
el('restoreBackup').onclick = async () => {
  const id = el('backupSelect').value;
  if (!id) return;
  if (!confirm(`Restore backup ${id}?`)) return;
  renderOps(await api(`/actions/restore/${id}`, { method: 'POST', body: JSON.stringify({ confirm: 'CONFIRM' }) }));
  await api('/index/rescan', { method: 'POST' });
  await loadSessions();
};

await loadSessions();
await loadBackups();
