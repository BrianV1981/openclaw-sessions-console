// Vendored/adapted from openclaw-nerve/server/lib/file-utils.ts (path safety subset)
import fs from 'node:fs/promises';
import path from 'node:path';

export async function resolveInsideRoot(root, candidatePath, options = {}) {
  const normalized = path.normalize(candidatePath);
  if (path.isAbsolute(normalized)) {
    const rp = await fs.realpath(normalized).catch(() => normalized);
    if (!rp.startsWith(root + path.sep) && rp !== root) return null;
    return rp;
  }

  const resolved = path.resolve(root, normalized);
  if (!resolved.startsWith(root + path.sep) && resolved !== root) return null;

  try {
    const real = await fs.realpath(resolved);
    if (!real.startsWith(root + path.sep) && real !== root) return null;
    return real;
  } catch {
    if (!options.allowNonExistent) return null;
    const parent = path.dirname(resolved);
    const parentReal = await fs.realpath(parent).catch(() => null);
    if (!parentReal) return null;
    if (!parentReal.startsWith(root + path.sep) && parentReal !== root) return null;
    return resolved;
  }
}
