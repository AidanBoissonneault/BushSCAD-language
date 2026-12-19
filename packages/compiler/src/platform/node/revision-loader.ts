import { readFileSync, realpathSync, existsSync } from 'node:fs';
import { isAbsolute, relative, resolve, dirname, join } from 'node:path';

/** Finds a historical project's nearest manifest without searching outside the snapshot. */
export function revisionProjectRoot(
  snapshotRoot: string,
  filePath: string,
): string {
  const root = resolve(snapshotRoot);
  assertInside(root, resolve(filePath));
  let directory = dirname(resolve(filePath));
  while (relative(root, directory) !== '') {
    assertInside(root, directory);
    if (existsSync(join(directory, 'bushscad.json'))) return directory;
    directory = dirname(directory);
  }
  return root;
}

/** Builds a confined snapshot loader; dependencies cannot fall back to live workspace paths. */
export function revisionLoader(
  rootPath: string,
): (path: string) => Uint8Array | null {
  const root = realpathSync(rootPath);
  return (path) => {
    const candidate = resolve(path);
    assertInside(root, candidate);
    try {
      assertInside(root, realpathSync(candidate));
      return new Uint8Array(readFileSync(candidate));
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') return null;
      throw error;
    }
  };
}

/** Checks lexical and resolved paths with the same containment policy. */
function assertInside(root: string, candidate: string): void {
  const child = relative(root, candidate);
  if (
    isAbsolute(child) ||
    child === '..' ||
    child.startsWith('..\\') ||
    child.startsWith('../')
  )
    throw new Error(
      `Historical dependency is outside the revision snapshot: ${candidate}`,
    );
}
