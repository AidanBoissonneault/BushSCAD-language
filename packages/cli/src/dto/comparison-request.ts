import type { CompilerRequest, CompilerRequestKind } from './types.js';

type ComparisonPaths = {
  absolute(value: unknown, label: string): string;
  within(root: string, file: string): void;
  allowed(path: string): void;
};

/** Enforces comparison-only options independently of ordinary preview/export requests. */
export function parseComparisonOptions(
  raw: Record<string, unknown>,
  kind: CompilerRequestKind,
  rootPath: string | undefined,
  hasPreviewInputs: boolean,
  paths: ComparisonPaths,
): Pick<CompilerRequest, 'comparisonBase' | 'comparisonArtifactCache'> {
  let comparisonBase: CompilerRequest['comparisonBase'];
  let comparisonArtifactCache: CompilerRequest['comparisonArtifactCache'];
  if (kind === 'compare') {
    if (!rootPath || raw.comparisonBase === undefined)
      throw new TypeError(
        'Comparison requires a target root and an explicit base.',
      );
    if (hasPreviewInputs)
      throw new TypeError(
        'Comparison does not accept preview overlays or cache controls.',
      );
    if (raw.comparisonBase === null) comparisonBase = null;
    else {
      comparisonBase = parseBase(raw.comparisonBase, paths);
    }
    comparisonArtifactCache = parseArtifactCache(
      raw.comparisonArtifactCache,
      paths,
    );
  } else if (
    raw.comparisonBase !== undefined ||
    raw.comparisonArtifactCache !== undefined
  )
    throw new TypeError(
      'Comparison fields are only valid for compare requests.',
    );

  return {
    ...(comparisonBase !== undefined ? { comparisonBase } : {}),
    ...(comparisonArtifactCache ? { comparisonArtifactCache } : {}),
  };
}

/** Resolves and confines the immutable Base snapshot separately from Target. */
function parseBase(
  value: unknown,
  paths: ComparisonPaths,
): NonNullable<CompilerRequest['comparisonBase']> {
  const base = value as Record<string, unknown>;
  if (
    !base ||
    typeof base !== 'object' ||
    Array.isArray(base) ||
    Object.keys(base).some((key) => !['filePath', 'rootPath'].includes(key))
  )
    throw new TypeError('Invalid comparison base.');
  const root = paths.absolute(base.rootPath, 'Comparison base root');
  const file = paths.absolute(base.filePath, 'Comparison base file');
  paths.within(root, file);
  paths.allowed(root);
  paths.allowed(file);
  return { filePath: file, rootPath: root };
}

/** Restricts artifact-cache mutations to validated digest identities and a host-owned root. */
function parseArtifactCache(
  value: unknown,
  paths: ComparisonPaths,
): CompilerRequest['comparisonArtifactCache'] {
  if (value === undefined) return undefined;
  const cache = value as Record<string, unknown>;
  if (
    !cache ||
    typeof cache !== 'object' ||
    Array.isArray(cache) ||
    Object.keys(cache).length !== 3 ||
    !(cache.baseKey === null || isDigest(cache.baseKey)) ||
    !isDigest(cache.targetKey)
  )
    throw new TypeError('Invalid comparison artifact cache.');
  const directory = paths.absolute(
    cache.directory,
    'Comparison cache directory',
  );
  paths.allowed(directory);
  return {
    directory,
    baseKey: cache.baseKey as string | null,
    targetKey: cache.targetKey as string,
  };
}

/** Rejects path fragments where a fixed-size artifact identity is expected. */
function isDigest(value: unknown): boolean {
  return typeof value === 'string' && /^[a-f0-9]{64}$/.test(value);
}
