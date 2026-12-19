/**
 * @author Aidan Boissonneault
 * @file cliArgs.test.ts
 * @purpose Tests cli args behavior in the cli in model analysis package.
 * @last-edited October 6, 2026
 */

import { describe, expect, it } from 'vitest';
import { parseArgs } from '../../src/cli/cliArgs.js';

describe('model analysis cli args', () => {
  it('parses analyze args', () => {
    expect(
      parseArgs([
        'analyze',
        'model.bscd',
        '--out',
        'out',
        '--env',
        'height=20',
        '--json',
      ]),
    ).toMatchObject({
      kind: 'analyze',
      filePath: 'model.bscd',
      outDir: 'out',
      env: { height: '20' },
      json: true,
    });
  });

  it('requires compare baseline and output directory', () => {
    expect(parseArgs(['compare', 'model.bscd'])).toEqual({
      kind: 'error',
      message: 'compare requires --baseline <name>',
    });
    expect(parseArgs(['compare', 'model.bscd', '--baseline', 'main'])).toEqual({
      kind: 'error',
      message: 'compare requires --out <dir>',
    });
  });

  it('parses the language suite command', () => {
    expect(
      parseArgs(['suite', 'examples/test_suite', '--out', 'suite-output']),
    ).toMatchObject({
      kind: 'suite',
      suiteRoot: 'examples/test_suite',
      outDir: 'suite-output',
    });
    expect(parseArgs(['suite', 'examples/test_suite'])).toEqual({
      kind: 'error',
      message: 'suite requires --out <dir>',
    });
  });
  it('keeps embedded equals signs and consumes separate and inline values', () => {
    expect(
      parseArgs([
        'compare',
        '--baseline=main',
        'part.bscd',
        '--out',
        'dir',
        '--env=label=a=b',
        '--width=640',
        '--height',
        '480',
        '--fail-on-warning',
      ]),
    ).toEqual({
      kind: 'compare',
      filePath: 'part.bscd',
      baseline: 'main',
      outDir: 'dir',
      env: { label: 'a=b' },
      width: 640,
      height: 480,
      json: false,
      failOnWarning: true,
    });
  });

  it('omits report flags from baseline commands', () => {
    expect(
      parseArgs([
        'baseline',
        'part.bscd',
        '--name=test',
        '--out=ignored',
        '--fail-on-warning',
      ]),
    ).toEqual({
      kind: 'baseline',
      name: 'test',
      filePath: 'part.bscd',
      env: {},
      width: 1280,
      height: 900,
      json: false,
    });
  });

  it.each([
    ['--out=', '--out requires a value'],
    ['--width', '--width requires a value'],
    ['--env=bad', '--env requires name=value'],
    ['--json=true', "Unknown option '--json=true'"],
  ])('rejects %s', (flag, message) => {
    expect(parseArgs(['analyze', 'part.bscd', flag])).toEqual({
      kind: 'error',
      message,
    });
  });
});
