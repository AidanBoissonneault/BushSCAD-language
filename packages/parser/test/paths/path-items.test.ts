import { expect, it } from 'vitest';
import { parse } from '../../src/core/parser.js';
import { parseOk } from '../fixtures/parse.js';
it('keeps planted line names stable across array expansion', () => {
  const ast = parseOk('sketch curve = path(plant edge = line([(1,2),(3,4)]));');
  expect(ast.statements[0]).toMatchObject({
    primitive: {
      items: [
        { name: 'edge', plant: true },
        { name: 'edge_1', plant: true },
      ],
    },
  });
});
it('points invalid closed body coordinates at the closing delimiter', () => {
  const result = parse('sketch curve = path(tab = closed(1));', 'test.bscd');
  expect(result.errors).toMatchObject([
    {
      message: 'closed() expects closed(x, y) or closed((x, y)).',
      span: { col: 35, endCol: 36 },
    },
  ]);
  expect(result.ast.statements[0]).toMatchObject({
    primitive: {
      closedBodies: [{ name: 'tab', point: [{ value: 0 }, { value: 0 }] }],
    },
  });
});
