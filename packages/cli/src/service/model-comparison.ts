import { compareFiles, ComparisonCompileError } from '@bushscad/compiler/node';
import type { ServiceRequest, ServiceResponse } from '../dto/types.js';
import { meshToDto } from '../dto/meshDto.js';

/** Runs a Git-independent comparison and preserves source errors without losing native failure details. */
export async function handleComparisonRequest(
  request: ServiceRequest,
  progress?: (phase: 'base' | 'target' | 'geometry') => void,
): Promise<ServiceResponse> {
  const started = Date.now();
  try {
    if (!request.rootPath)
      throw new Error('Comparison requires a target snapshot root.');
    const result = await compareFiles(
      request.comparisonBase ?? null,
      { filePath: request.filePath, rootPath: request.rootPath },
      request.env,
      progress,
      request.comparisonArtifactCache,
    );
    return {
      id: request.id,
      kind: request.kind,
      ok: true,
      env: [],
      elapsedMs: Date.now() - started,
      comparison: {
        ...result,
        common: result.common.map(meshToDto),
        added: result.added.map(meshToDto),
        removed: result.removed.map(meshToDto),
      },
    };
  } catch (error) {
    const errors =
      error instanceof ComparisonCompileError
        ? error.errors.map((item) => ({
            ...item,
            message: `${error.side}: ${item.message}`,
          }))
        : [
            {
              message: `Geometry comparison failed: ${comparisonErrorMessage(error)}`,
              span: { file: '(comparison)', line: 1, col: 1 },
            },
          ];
    return {
      id: request.id,
      kind: request.kind,
      ok: false,
      env: [],
      elapsedMs: Date.now() - started,
      errors,
    };
  }
}

/** OCCT can throw structured error objects as well as JavaScript Error instances. */
function comparisonErrorMessage(error: unknown): string {
  if (
    error &&
    typeof error === 'object' &&
    'message' in error &&
    typeof error.message === 'string'
  )
    return error.message;
  return String(error);
}
