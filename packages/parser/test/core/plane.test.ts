import type { FaceRef, PlaneDecl } from '@bushscad/ir';
import { describe, expect, it } from 'vitest';
import { bodyStmt, part as component } from '../fixtures/part-selectors.js';
import { faceChain } from '../fixtures/face-ref-format.js';
import { parseOk } from '../fixtures/parse.js';

describe('parser — plane', () => {
  it('parses named plane , @faceRef', () => {
    const ast = parseOk(
      'part plate { sketch b = rect(1,1); obj b = extrude(b,1); plane work = offset(10 , @b.top); }',
    );
    const c = component(ast, 'plate');
    const p = bodyStmt<PlaneDecl>(c, 'plane');
    expect(p.kind).toBe('plane');
    expect(p.name).toBe('work');
    expect(p.from).toMatchObject({ kind: 'faceRef' });
  });

  it('parses named plane chained , @another plane', () => {
    const ast = parseOk(
      'part p { sketch b = rect(1,1); obj b = extrude(b,1); plane lvl1 = offset(5 , @b.top); plane lvl2 = offset(10 , @lvl1); }',
    );
    const c = component(ast, 'p');
    const planes = c.body.statements.filter(
      (s) => s.kind === 'plane',
    ) as PlaneDecl[];
    expect(planes).toHaveLength(2);
    expect(planes[1].from).toMatchObject({ kind: 'faceRef' });
    expect(faceChain(planes[1].from as FaceRef)).toBe('lvl1');
  });
});
