import { expect, it } from 'vitest';
import { parse } from '../../../src/index.js';

it('reserves the opening even when the supplied list is empty', () => {
  const { ast, errors } = parse(
    'shell(body, 1, faces: [], open: [1]);',
    'test.bscd',
  );
  expect(errors.map((e) => e.message)).toEqual([
    "shell() got duplicate argument 'open'",
  ]);
  expect(ast.statements[0]).toMatchObject({ kind: 'shell', openFaces: [] });
});

it('retains a positional target after a named radius and diagnoses a later alias', () => {
  const { ast, errors } = parse(
    'fillet(radius: 2, @body.top.edges, object: @other.top.edges);',
    'test.bscd',
  );
  expect(errors.map((e) => e.message)).toEqual([
    "fillet() got duplicate argument 'target'",
  ]);
  expect(ast.statements[0]).toMatchObject({
    kind: 'fillet',
    radius: { value: 2 },
    target: { span: { col: 19, endCol: 34 } },
  });
});
