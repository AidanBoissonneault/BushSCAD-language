import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import {
  indexFontDirectories,
  installedFontDirectories,
} from './installed-font-index.js';

/** Fingerprints installed font choices so cached text solids cannot outlive their outline inputs. */
export async function fontRuntimeIdentity(): Promise<string> {
  const index = indexFontDirectories(installedFontDirectories());
  const hash = createHash('sha256').update(JSON.stringify([...index].sort()));
  for (const path of [...new Set(index.values())].sort())
    hash.update(path).update(await readFile(path));
  return hash.digest('hex');
}
