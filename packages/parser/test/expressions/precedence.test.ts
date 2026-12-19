import { expect, it } from 'vitest';
import { parseOk } from '../fixtures/parse.js';

it('folds equal operators left after a tighter right operand', () => {
  expect(parseOk('var x = 10 - 6 / -2 - 1;').statements[0]).toMatchObject({
    value: {
      op: '-',
      left: {
        op: '-',
        left: { value: 10 },
        right: {
          op: '/',
          left: { value: 6 },
          right: { op: '-', operand: { value: 2 } },
        },
      },
      right: { value: 1 },
    },
  });
});

it('keeps logical precedence inside a condition and chains the fallback to the right', () => {
  expect(
    parseOk('var x = a || b && !c ? (d ? 1 : 2) : e ? 3 : 4;').statements[0],
  ).toMatchObject({
    value: {
      kind: 'ternary',
      condition: { op: '||', right: { op: '&&', right: { op: '!' } } },
      then: { kind: 'ternary' },
      else: { kind: 'ternary', then: { value: 3 }, else: { value: 4 } },
    },
  });
});
