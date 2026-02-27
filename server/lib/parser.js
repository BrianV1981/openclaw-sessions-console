export function extractText(content) {
  if (!content) return '';
  if (typeof content === 'string') return content;
  if (Array.isArray(content)) {
    return content
      .map((c) => {
        if (typeof c === 'string') return c;
        if (c?.type === 'text') return c?.text || '';
        if (c?.type === 'toolCall') return `[toolCall:${c.name || 'unknown'}]`;
        if (c?.type === 'toolResult') return `[toolResult:${c.toolName || c.name || 'unknown'}]`;
        return JSON.stringify(c);
      })
      .join('\n');
  }
  return JSON.stringify(content);
}

export function parseLine(line) {
  try {
    return JSON.parse(line);
  } catch {
    return null;
  }
}
