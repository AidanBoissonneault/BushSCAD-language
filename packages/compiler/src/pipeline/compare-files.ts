import {
  revisionLoader,
  revisionProjectRoot,
} from '../platform/node/revision-loader.js';
import { compileSource } from './compileSource.js';
import { getBridge } from '../platform/node/nodeOcct.js';
import { resolveNodeFonts } from '../platform/node/fonts/resolve-node-fonts.js';
import type { CompileDocumentResult } from '../types/types.js';
import type { SolidComparison } from '@bushscad/occt-bridge';
import type { CompileError } from '@bushscad/ir';
import {
  readComparisonArtifact,
  writeComparisonArtifact,
  removeComparisonArtifact,
  type ComparisonArtifactCacheOptions,
} from '../platform/node/comparison-artifact-cache.js';

export type ComparisonFile = { filePath: string; rootPath: string };

/** Preserves revision source spans and side identity across the service boundary. */
export class ComparisonCompileError extends Error {
  constructor(
    readonly side: 'Base' | 'Target',
    readonly errors: CompileError[],
  ) {
    super(`${side}: ${errors.map((error) => error.message).join('\n')}`);
  }
}

/** Compiles a snapshot with confined loaders; historical imports cannot fall back to live disk. */
export function compileComparisonFile(
  input: ComparisonFile,
  env: Record<string, string> = {},
): CompileDocumentResult {
  const root = revisionProjectRoot(input.rootPath, input.filePath);
  const read = revisionLoader(input.rootPath);
  const source = read(input.filePath);
  if (!source)
    throw new Error(`Historical entrypoint is missing: ${input.filePath}`);
  const result = compileSource({
    source: new TextDecoder().decode(source),
    filePath: input.filePath,
    rootPath: root,
    env,
    loadFile: (path) => {
      const data = read(path);
      return data ? new TextDecoder().decode(data) : null;
    },
    loadAsset: read,
  });
  if (result.ok) resolveNodeFonts(result.program, result.assets, root);
  return result;
}

/** Evaluates both snapshots under one installed compiler/kernel and compares their solid occupancy. */
export async function compareFiles(
  base: ComparisonFile | null,
  target: ComparisonFile,
  env: Record<string, string> = {},
  progress?: (phase: 'base' | 'target' | 'geometry') => void,
  cache?: ComparisonArtifactCacheOptions,
): Promise<SolidComparison> {
  let usedCachedArtifact = false;
  const compile = (input: ComparisonFile, side: 'Base' | 'Target') => {
    try {
      const result = compileComparisonFile(input, env);
      if (!result.ok) throw new ComparisonCompileError(side, result.errors);
      return result;
    } catch (error) {
      if (error instanceof ComparisonCompileError) throw error;
      throw new ComparisonCompileError(side, [
        {
          message: error instanceof Error ? error.message : String(error),
          span: { file: input.filePath, line: 1, col: 1 },
        },
      ]);
    }
  };
  const prepare = async (
    input: ComparisonFile,
    side: 'Base' | 'Target',
    key: string | null | undefined,
  ) => {
    const cached =
      cache && key
        ? await readComparisonArtifact(cache.directory, key)
        : undefined;
    if (cached) {
      usedCachedArtifact = true;
      return cached;
    }
    const compiled = compile(input, side);
    const artifact = (await getBridge()).prepareComparison(compiled);
    if (cache && key)
      await writeComparisonArtifact(cache.directory, key, artifact);
    return artifact;
  };
  progress?.('base');
  const a = base ? await prepare(base, 'Base', cache?.baseKey) : null;
  progress?.('target');
  const b = await prepare(target, 'Target', cache?.targetKey);
  progress?.('geometry');
  try {
    return (await getBridge()).comparePrepared(a, b);
  } catch (error) {
    if (!cache || !usedCachedArtifact) throw error;
    // A syntactically valid cache file may still contain invalid BRep. Rebuild once.
    await removeComparisonArtifact(cache.directory, cache.baseKey);
    await removeComparisonArtifact(cache.directory, cache.targetKey);
    return compareFiles(base, target, env, progress, cache);
  }
}
