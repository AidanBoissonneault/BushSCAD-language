import {
  mkdir,
  readFile,
  readdir,
  rm,
  stat,
  writeFile,
  utimes,
} from 'node:fs/promises';
import { join } from 'node:path';
import { createHash } from 'node:crypto';
import type { PreparedComparisonRevision } from '@bushscad/occt-bridge';

export type ComparisonArtifactCacheOptions = {
  directory: string;
  baseKey: string | null;
  targetKey: string;
};
const MAX_BYTES = 128 * 1024 * 1024;

/** Reads a bounded native artifact entry; malformed or truncated JSON is a recoverable miss. */
export async function readComparisonArtifact(
  directory: string,
  key: string,
): Promise<PreparedComparisonRevision | undefined> {
  const path = artifactPath(directory, key);
  try {
    if ((await stat(path)).size > MAX_BYTES) return undefined;
    const value: unknown = JSON.parse(await readFile(path, 'utf8'));
    if (
      !value ||
      typeof value !== 'object' ||
      !('format' in value) ||
      value.format !== 'occt-comparison-v1' ||
      !('shapes' in value) ||
      !Array.isArray(value.shapes) ||
      !value.shapes.every(
        (shape) =>
          typeof shape === 'string' && /^[A-Za-z0-9+/]*={0,2}$/.test(shape),
      )
    )
      return undefined;
    if (
      !('key' in value) ||
      value.key !== key ||
      !('digest' in value) ||
      value.digest !==
        createHash('sha256').update(value.shapes.join('\n')).digest('hex')
    )
      return undefined;
    const shapes = value.shapes.map(
      (shape: string) => new Uint8Array(Buffer.from(shape, 'base64')),
    );
    if (shapes.some((shape) => shape.byteLength === 0)) return undefined;
    await utimes(path, new Date(), new Date());
    return { format: 'occt-comparison-v1', shapes };
  } catch {
    return undefined;
  }
}

/** Stores native artifacts with a 128 MiB LRU budget; oversized revisions remain uncached. */
export async function writeComparisonArtifact(
  directory: string,
  key: string,
  artifact: PreparedComparisonRevision,
): Promise<void> {
  const path = artifactPath(directory, key);
  const shapes = artifact.shapes.map((shape) =>
    Buffer.from(shape).toString('base64'),
  );
  const data = JSON.stringify({
    format: artifact.format,
    key,
    digest: createHash('sha256').update(shapes.join('\n')).digest('hex'),
    shapes,
  });
  if (Buffer.byteLength(data) > MAX_BYTES) return;
  await mkdir(directory, { recursive: true });
  const entries = await Promise.all(
    (await readdir(directory))
      .filter((name) => /^[a-f0-9]{64}\.json$/.test(name))
      .map(async (name) => ({ name, info: await stat(join(directory, name)) })),
  );
  let bytes = entries.reduce((sum, entry) => sum + entry.info.size, 0);
  let count = entries.length;
  for (const entry of entries.sort((a, b) => a.info.mtimeMs - b.info.mtimeMs)) {
    if (bytes + Buffer.byteLength(data) <= MAX_BYTES && count < 128) break;
    await rm(join(directory, entry.name), { force: true });
    bytes -= entry.info.size;
    count--;
  }
  await writeFile(path, data);
}

/** Restricts cache mutations to one digest-named file under the caller-owned cache directory. */
function artifactPath(directory: string, key: string): string {
  if (!/^[a-f0-9]{64}$/.test(key))
    throw new Error('Invalid comparison artifact cache identity.');
  return join(directory, `${key}.json`);
}

/** Invalidates a native artifact rejected by OCCT so a retry cannot reuse the corrupt bytes. */
export async function removeComparisonArtifact(
  directory: string,
  key: string | null,
): Promise<void> {
  if (key) await rm(artifactPath(directory, key), { force: true });
}
