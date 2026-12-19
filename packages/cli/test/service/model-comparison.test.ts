import { describe, expect, it, vi } from 'vitest';
import { resolve } from 'node:path';
const mocks = vi.hoisted(() => ({ compare: vi.fn() }));
vi.mock('@bushscad/compiler/node', async (original) => ({
  ...(await original<typeof import('@bushscad/compiler/node')>()),
  compareFiles: mocks.compare,
}));
import { ComparisonCompileError } from '@bushscad/compiler/node';
import { handleComparisonRequest } from '../../src/service/model-comparison.js';
const request = {
  id: 1,
  kind: 'compare' as const,
  filePath: resolve('snapshot/model.bscd'),
  rootPath: resolve('snapshot'),
  comparisonBase: null,
};

describe('comparison service failures', () => {
  it('retains Base diagnostics and their historical source spans', async () => {
    const span = { file: resolve('base/module.bscd'), line: 12, col: 3 };
    mocks.compare.mockRejectedValueOnce(
      new ComparisonCompileError('Base', [{ message: 'Unknown name', span }]),
    );
    const result = await handleComparisonRequest(request);
    expect(result.ok).toBe(false);
    if (!result.ok)
      expect(result.errors).toEqual([{ message: 'Base: Unknown name', span }]);
  });
  it('reports structured kernel errors without inventing a working-file navigation target', async () => {
    mocks.compare.mockRejectedValueOnce({
      message: 'Boolean union failed',
      span: { file: '(occt)', line: 1, col: 1 },
    });
    const result = await handleComparisonRequest(request);
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.errors[0].message).toContain('Boolean union failed');
      expect(result.errors[0].span.file).toBe('(comparison)');
    }
  });
});
