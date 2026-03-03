export function deriveSpeakerType(message, toolMessageIds = new Set()) {
  const role = String(message?.role || '').toLowerCase();
  const type = String(message?.type || '').toLowerCase();

  if (type === 'toolresult' || type === 'tool_result' || role === 'toolresult') return 'toolresult';
  if (toolMessageIds.has(message?.message_id)) return 'tool';
  if (role === 'tool') return 'tool';
  if (role === 'user' || role === 'human') return 'human';
  if (role === 'assistant' || role === 'agent') return 'agent';
  if (role === 'system') return 'system';
  return 'unknown';
}

export function deriveParticipants(messages, session) {
  const set = new Set();
  for (const m of messages || []) {
    const role = String(m?.role || '').toLowerCase();
    if (role === 'user' || role === 'human') set.add('human');
    if (role === 'assistant' || role === 'agent') {
      if (session?.agent_name) set.add(`agent:${session.agent_name}`);
      else set.add('agent');
    }
  }
  if (!set.size && session?.agent_name) set.add(`agent:${session.agent_name}`);
  return [...set];
}

export function classifySession(messages = []) {
  const nonSystem = messages.filter((m) => String(m?.role || '').toLowerCase() !== 'system');
  const hasHuman = nonSystem.some((m) => {
    const role = String(m?.role || '').toLowerCase();
    const text = String(m?.content_text || '').trim();
    return (role === 'user' || role === 'human') && text.length > 0;
  });
  if (!hasHuman) return 'Agent-internal';

  const firstNonSystem = nonSystem.find(Boolean);
  const firstIsHuman = ['user', 'human'].includes(String(firstNonSystem?.role || '').toLowerCase());
  const assistantCount = nonSystem.filter((m) => ['assistant', 'agent'].includes(String(m?.role || '').toLowerCase())).length;
  const humanCount = nonSystem.filter((m) => ['user', 'human'].includes(String(m?.role || '').toLowerCase())).length;

  if (firstIsHuman && assistantCount <= humanCount * 2 + 2) return 'Human-led';
  return 'Mixed';
}

function parseJson(str) {
  if (!str) return null;
  try { return JSON.parse(str); } catch { return null; }
}

function extractTextFromPart(part) {
  if (!part) return '';
  if (typeof part.text === 'string') return part.text;
  if (typeof part.content === 'string') return part.content;
  if (Array.isArray(part.content)) return part.content.map((x) => (typeof x === 'string' ? x : JSON.stringify(x))).join('\n');
  return '';
}

function dedupeStrings(items) {
  const seen = new Set();
  const out = [];
  for (const item of items) {
    const key = String(item || '').trim();
    if (!key || seen.has(key)) continue;
    seen.add(key);
    out.push(key);
  }
  return out;
}

export function extractThinkingSections(contentJson, contentText) {
  const chunks = [];
  const parsed = parseJson(contentJson);
  if (Array.isArray(parsed)) {
    for (const part of parsed) {
      const type = String(part?.type || '').toLowerCase();
      if (['thinking', 'reasoning', 'analysis'].includes(type)) {
        const txt = extractTextFromPart(part);
        if (txt.trim()) chunks.push(txt.trim());
      }
    }
  } else if (parsed && typeof parsed === 'object') {
    const type = String(parsed?.type || '').toLowerCase();
    if (['thinking', 'reasoning', 'analysis'].includes(type)) {
      const txt = extractTextFromPart(parsed) || JSON.stringify(parsed);
      if (txt.trim()) chunks.push(txt.trim());
    }
    if (parsed.thinking || parsed.reasoning || parsed.analysis) {
      const txt = String(parsed.thinking || parsed.reasoning || parsed.analysis || '').trim();
      if (txt) chunks.push(txt);
    }
  }

  let visibleText = String(contentText || '');

  const tagRegex = /<(thinking|reasoning)[^>]*>([\s\S]*?)<\/\1>/gim;
  visibleText = visibleText.replace(tagRegex, (_m, _tag, inner) => {
    const text = String(inner || '').trim();
    if (text) chunks.push(text);
    return '';
  });

  const lineBlockRegex = /(^(?:\s*)(?:thinking|reasoning)\s*:\s*[\s\S]*?)(?=\n\n|$)/gim;
  visibleText = visibleText.replace(lineBlockRegex, (block) => {
    const text = String(block || '').trim();
    if (text) chunks.push(text);
    return '';
  });

  return {
    thinkingChunks: dedupeStrings(chunks),
    visibleText: visibleText.trim(),
  };
}

export function stripToolMarkers(text = '') {
  return String(text)
    .split('\n')
    .filter((line) => !/^\s*\[tool(?:Call|Result):.*\]\s*$/i.test(line))
    .join('\n')
    .trim();
}

export function isPureThinkingPayload(text = '') {
  const t = String(text || '').trim();
  if (!t) return false;
  try {
    const parsed = JSON.parse(t);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return false;
    const type = String(parsed.type || '').toLowerCase();
    if (type === 'thinking' || type === 'reasoning' || type === 'analysis') return true;
    if (parsed.thinkingSignature && !parsed.role && !parsed.message) return true;
    return false;
  } catch {
    return false;
  }
}
