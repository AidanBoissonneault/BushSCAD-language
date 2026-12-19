import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { parseCompilerRequest } from '../../src/dto/request-parser.js';
import { parseServiceMessage } from '../../src/dto/message-parser.js';

describe('comparison service contract', () => {
  const rootPath = resolve('revision');
  const filePath = resolve('revision/model.bscd');
  it('accepts an explicit empty base and rejects mixed live-preview inputs', () => {
    expect(
      parseCompilerRequest({
        kind: 'compare',
        filePath,
        rootPath,
        comparisonBase: null,
      }).comparisonBase,
    ).toBeNull();
    expect(() =>
      parseCompilerRequest({ kind: 'compare', filePath, rootPath }),
    ).toThrow('explicit base');
    expect(() =>
      parseCompilerRequest({
        kind: 'compare',
        filePath,
        rootPath,
        comparisonBase: null,
        overlays: { [filePath]: 'live' },
      }),
    ).toThrow('overlays');
  });
  it('confines each side to its own root and rejects unsupported cache options', () => {
    expect(() =>
      parseCompilerRequest({
        kind: 'compare',
        filePath,
        rootPath,
        comparisonBase: { filePath: resolve('outside.bscd'), rootPath },
      }),
    ).toThrow('outside');
    expect(() =>
      parseCompilerRequest({
        kind: 'compare',
        filePath,
        rootPath,
        comparisonBase: null,
        comparisonArtifactCache: {
          directory: rootPath,
          baseKey: null,
          targetKey: '../escape',
        },
      }),
    ).toThrow('cache');
    expect(() =>
      parseCompilerRequest({
        kind: 'preview',
        filePath,
        rootPath,
        comparisonBase: null,
      }),
    ).toThrow('only valid');
  });
  it('validates progress phases and comparison responses', () => {
    expect(
      parseServiceMessage({
        kind: 'comparison-progress',
        id: 2,
        phase: 'geometry',
      }),
    ).toEqual({ kind: 'comparison-progress', id: 2, phase: 'geometry' });
    expect(() =>
      parseServiceMessage({
        kind: 'comparison-progress',
        id: 2,
        phase: 'unknown',
      }),
    ).toThrow();
    expect(
      parseServiceMessage({
        kind: 'compare',
        id: 2,
        ok: false,
        env: [],
        elapsedMs: 0,
        errors: [],
      }).kind,
    ).toBe('compare');
  });
});
