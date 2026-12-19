import { describe, expect, it } from 'vitest';
import type { PlaceStatement } from '@bushscad/ir';
import { parse } from '../../src/core/parser.js';
import { parseOk, parsePart } from '../fixtures/parse.js';
import { bodyStmt } from '../fixtures/part-selectors.js';
describe('place origin overload parsing', () => {
  it('keeps one unlabeled angle distinct from explicit axes', () => {
    expect(parseOk('place(body) rotate(1);').statements[0]).toMatchObject({
      rotate: { kind: 'default', angle: { value: 1 } },
    });
    expect(parseOk('place(body) rotate(y:2,1,3);').statements[0]).toMatchObject(
      {
        rotate: {
          kind: 'axes',
          x: { value: 1 },
          y: { value: 2 },
          z: { value: 3 },
        },
      },
    );
  });
  it('retains axis mode after a rejected label', () => {
    const result = parse('place(body) rotate(w:2,1);', 'test.bscd');
    expect(result.errors.map((e) => e.message)).toEqual([
      "Unknown rotate axis 'w'",
    ]);
    expect(result.ast.statements[0]).toMatchObject({
      rotate: { kind: 'axes', x: { value: 1 }, y: null, z: null },
    });
  });
  it('parses place(component) at top level', () => {
    const ast = parseOk('place(body);');
    const place = ast.statements.find(
      (stmt): stmt is PlaceStatement => stmt.kind === 'place',
    );

    expect(place?.component).toBe('body');
    expect(place?.target).toBeNull();
  });

  it('parses place(component) without a target', () => {
    const place = bodyStmt<PlaceStatement>(
      parsePart('part p { place(body); }'),
      'place',
    );

    expect(place.component).toBe('body');
    expect(place.target).toBeNull();
    expect(place.sourceAnchor).toBeNull();
  });

  it('parses place-time rotation on origin placement', () => {
    const place = bodyStmt<PlaceStatement>(
      parsePart('part p { place(body) rotateZ(45deg); }'),
      'place',
    );

    expect(place.target).toBeNull();
    expect(place.rotate).toMatchObject({ kind: 'axes' });
  });
});
