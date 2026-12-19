import { mkdtemp, writeFile, rm, mkdir } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, dirname, resolve } from 'node:path';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { getBridge } from '../../src/platform/node/nodeOcct.js';
import {
  compareFiles,
  compileComparisonFile,
} from '../../src/pipeline/compare-files.js';

let root: string;
beforeAll(async () => {
  root = await mkdtemp(join(tmpdir(), 'bushscad-compare-test-'));
});
afterAll(async () => {
  if (
    root &&
    dirname(root) === resolve(tmpdir()) &&
    root.startsWith(join(tmpdir(), 'bushscad-compare-test-'))
  )
    await rm(root, { recursive: true, force: true });
});

describe('snapshot compilation isolation', () => {
  it('uses the nearest historical project manifest while confining imports to the snapshot', async () => {
    const project = join(root, 'project');
    await mkdir(project);
    await writeFile(
      join(project, 'model.bscd'),
      "import { height } from '../dependency.bscd'; part model { obj block = cube([10, 10, height]); }",
    );
    await writeFile(join(root, 'dependency.bscd'), 'export var height = 12;');
    await writeFile(
      join(project, 'bushscad.json'),
      JSON.stringify({ version: 1, entrypoints: ['model.bscd'] }),
    );
    const result = compileComparisonFile({
      rootPath: root,
      filePath: join(project, 'model.bscd'),
    });
    expect(result.ok).toBe(true);
    expect(result.workspace.manifestPath?.replaceAll('\\', '/')).toBe(
      join(project, 'bushscad.json').replaceAll('\\', '/'),
    );
  });
  it('rejects imported source that escapes a revision snapshot', async () => {
    await writeFile(
      join(root, 'escape.bscd'),
      "import { value } from '../outside.bscd'; part model { obj block = cube([value, 10, 10]); }",
    );
    expect(() =>
      compileComparisonFile({
        rootPath: root,
        filePath: join(root, 'escape.bscd'),
      }),
    ).toThrow('outside');
  });
  it('rejects entrypoints outside the snapshot', () => {
    expect(() =>
      compileComparisonFile({
        rootPath: root,
        filePath: join(root, '..', 'outside.bscd'),
      }),
    ).toThrow('outside');
  });
  it('preserves side-specific parse errors', async () => {
    await writeFile(join(root, 'bad.bscd'), 'this is invalid syntax');
    await writeFile(
      join(root, 'good.bscd'),
      'part model { obj block = cube([10, 10, 10]); }',
    );
    await expect(
      compareFiles(
        { rootPath: root, filePath: join(root, 'bad.bscd') },
        { rootPath: root, filePath: join(root, 'good.bscd') },
      ),
    ).rejects.toThrow('Base:');
  });
});

describe('real OCCT revision comparison', () => {
  const box = 'part model { obj block = cube([10, 10, 10]); }';
  const tall = 'part model { obj block = cube([10, 10, 15]); }';
  it.each([
    ['sketch-only', 'sketch profile = rect(10, 10);', /sketch-only/],
    [
      'open surface',
      'part model { sketch profile = rect(10, 10); surface skin = fill(profile); }',
      /open surfaces/,
    ],
  ])(
    'reports unsupported %s output instead of no change',
    async (_name, source, message) => {
      await writeFile(join(root, 'unsupported.bscd'), source as string);
      await expect(
        compareFiles(null, {
          rootPath: root,
          filePath: join(root, 'unsupported.bscd'),
        }),
      ).rejects.toThrow(message as RegExp);
    },
    120_000,
  );
  it('uses the same explicit environment overrides for both historical models', async () => {
    await writeFile(
      join(root, 'env-base.bscd'),
      'env height fallback 10; part model { obj block = cube([10, 10, height]); }',
    );
    await writeFile(
      join(root, 'env-target.bscd'),
      'env height fallback 15; part model { obj block = cube([10, 10, height]); }',
    );
    const result = await compareFiles(
      { rootPath: root, filePath: join(root, 'env-base.bscd') },
      { rootPath: root, filePath: join(root, 'env-target.bscd') },
      { height: '12' },
    );
    expect(result.volumes.common).toBeCloseTo(1200, 3);
    expect(result.volumes.added).toBe(0);
    expect(result.volumes.removed).toBe(0);
  }, 120_000);
  it('reuses lossless revision artifacts and rebuilds corrupt cache entries', async () => {
    await writeFile(join(root, 'cache-base.bscd'), box);
    await writeFile(join(root, 'cache-target.bscd'), tall);
    const bridge = await getBridge();
    const prepare = vi.spyOn(bridge, 'prepareComparison');
    try {
      const base = { rootPath: root, filePath: join(root, 'cache-base.bscd') };
      const target = {
        rootPath: root,
        filePath: join(root, 'cache-target.bscd'),
      };
      const cache = {
        directory: join(root, 'artifacts'),
        baseKey: 'a'.repeat(64),
        targetKey: 'b'.repeat(64),
      };
      const first = await compareFiles(base, target, {}, undefined, cache);
      expect(prepare).toHaveBeenCalledTimes(2);
      const repeated = await compareFiles(base, target, {}, undefined, cache);
      expect(prepare).toHaveBeenCalledTimes(2);
      expect(repeated.volumes).toEqual(first.volumes);
      await writeFile(
        join(cache.directory, `${cache.targetKey}.json`),
        '{broken',
      );
      const recovered = await compareFiles(base, target, {}, undefined, cache);
      expect(prepare).toHaveBeenCalledTimes(3);
      expect(recovered.volumes).toEqual(first.volumes);
    } finally {
      prepare.mockRestore();
    }
  }, 120_000);
  it.each([
    ['identical', box, box, 1000, 0, 0],
    [
      'equivalent construction',
      box,
      'part model { sketch profile = rect(10, 10); obj alternative = extrude(profile, 10); }',
      1000,
      0,
      0,
    ],
    [
      'renamed',
      box,
      'part renamed { obj different = cube([10, 10, 10]); }',
      1000,
      0,
      0,
    ],
    ['shrunk', tall, box, 1000, 0, 500],
    [
      'translated',
      box,
      'part model { obj block = cube([10, 10, 10]); transform(block, translate(x: 5)); }',
      500,
      500,
      500,
    ],
    [
      'disjoint',
      box,
      'part model { obj block = cube([10, 10, 10]); transform(block, translate(x: 20)); }',
      0,
      1000,
      1000,
    ],
    [
      'touching',
      box,
      'part model { obj block = cube([10, 10, 10]); transform(block, translate(x: 10)); }',
      0,
      1000,
      1000,
    ],
    [
      'overlapping assembly',
      box,
      'part one { obj a = cube([10, 10, 10]); } part two { obj b = cube([10, 10, 10]); transform(b, translate(x: 5)); }',
      1000,
      500,
      0,
    ],
    ['empty target', box, '', 0, 0, 1000],
    ['empty base', '', box, 0, 1000, 0],
    ['both empty', '', '', 0, 0, 0],
    [
      'new hole',
      box,
      'part model { obj block = cube([10, 10, 10]); sketch hole = circle(2); obj opening = cut(hole, through block, @block.top.center); }',
      1000 - Math.PI * 10,
      0,
      Math.PI * 10,
    ],
  ])(
    '%s preserves the solid partition',
    async (_name, a, b, common, added, removed) => {
      await writeFile(join(root, 'base.bscd'), a as string);
      await writeFile(join(root, 'target.bscd'), b as string);
      const result = await compareFiles(
        { rootPath: root, filePath: join(root, 'base.bscd') },
        { rootPath: root, filePath: join(root, 'target.bscd') },
      );
      expect(result.volumes.common).toBeCloseTo(common as number, 3);
      expect(result.volumes.added).toBeCloseTo(added as number, 3);
      expect(result.volumes.removed).toBeCloseTo(removed as number, 3);
    },
    120_000,
  );

  it('partitions extended boxes into common and added volume without relocating them', async () => {
    await writeFile(
      join(root, 'a.bscd'),
      'part model { obj block = cube([10, 10, 10]); }',
    );
    await writeFile(
      join(root, 'b.bscd'),
      'part model { obj renamed = cube([10, 10, 15]); }',
    );
    const result = await compareFiles(
      { rootPath: root, filePath: join(root, 'a.bscd') },
      { rootPath: root, filePath: join(root, 'b.bscd') },
    );
    expect(result.volumes.common).toBeCloseTo(1000, 3);
    expect(result.volumes.added).toBeCloseTo(500, 3);
    expect(result.volumes.removed).toBeCloseTo(0, 3);
    expect(result.common).toHaveLength(1);
    expect(result.added).toHaveLength(1);
    expect(result.removed).toHaveLength(0);
  }, 120_000);
});
