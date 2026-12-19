import { expect, it } from 'vitest';
import { parse } from '../../src/core/parser.js';

it('keeps the first mirror plane across aliases', () => {
  const result = parse('mirror(object:base,plane:X,across:Y);', 'test.bscd');
  expect(result.errors.map((e) => e.message)).toEqual([
    "mirror() got duplicate argument 'across'",
  ]);
  expect(result.ast.statements[0]).toMatchObject({
    target: 'base',
    across: { kind: 'world', axis: 'X' },
  });
});

it('validates duplicate fit values first and reserves explicitly supplied defaults', () => {
  const result = parse(
    'fit(kind:press,type:bad,peg,into,hole,tolerance:normal,extra);',
    'test.bscd',
  );
  expect(result.errors.map((e) => e.message)).toEqual([
    "Unknown fit kind 'bad'. Expected: clearance, slip, press, interference, loose, tight",
    "fit() got duplicate argument 'fitKind'",
    'fit() accepts at most 5 positional arguments',
  ]);
  expect(result.ast.statements[0]).toMatchObject({
    fitKind: 'press',
    fitName: 'peg',
    targetName: 'hole',
    toleranceLevel: 'normal',
  });
});
