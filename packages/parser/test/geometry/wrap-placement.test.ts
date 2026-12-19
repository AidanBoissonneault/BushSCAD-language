import { describe, expect, it } from 'vitest';
import type { CutOp, ExtrudeOp, FaceRef, ObjDecl } from '@bushscad/ir';
import { parse } from '../../src/core/parser.js';

import { parsePart } from '../fixtures/parse.js';
import { bodyStmt } from '../fixtures/part-selectors.js';
import { part as findPart } from '../fixtures/part-selectors.js';
describe('curved wrap placement syntax', () => {
  it.each(['@a.[].top(wrap)', '[@a.top(wrap),@b.top].[]'])(
    'ignores wrap when %s expands to no targets',
    (placement) => {
      const result = parse(
        `part p { obj r = cut(s,1,${placement}); }`,
        'test.bscd',
      );
      expect(result.errors.map((e) => e.message)).toEqual([
        'Reference selector arrays must contain at least one identifier',
      ]);
      expect(
        bodyStmt<ObjDecl>(findPart(result.ast, 'p'), 'obj').operation,
      ).toMatchObject({ kind: 'cut', wrap: false });
    },
  );

  it('parses wrap from curved placement arguments', () => {
    const part = parsePart(`
part p {
    sketch profile = circle(5);
    obj cyl = extrude(profile, 10);
    obj label = cut(profile, 0.5, @cyl.curved(0deg, wrap));
    obj rib = extrude(profile, 1, @cyl.curved(45deg, wrap));
}
`);

    const cut = bodyStmt<ObjDecl>(part, 'obj', 1).operation as CutOp;
    const extrude = bodyStmt<ObjDecl>(part, 'obj', 2).operation as ExtrudeOp;

    expect(cut.wrap).toBe(true);
    expect((cut.from as FaceRef).surfaceAngle).toBeDefined();
    expect(extrude.wrap).toBe(true);
    expect((extrude.from as FaceRef).surfaceAngle).toBeDefined();
  });
});
