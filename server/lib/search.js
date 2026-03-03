export function normalizeFtsQuery(input) {
  const raw = String(input || '').trim();
  if (!raw) return '';

  const tokens = raw
    .replace(/[^\p{L}\p{N}_]+/gu, ' ')
    .split(/\s+/)
    .map((t) => t.trim().toLowerCase())
    .filter(Boolean);

  if (!tokens.length) return '';
  return tokens.join(' AND ');
}
