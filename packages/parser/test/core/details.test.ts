import type {
  AnchorDecl,
  ChamferDetail,
  FaceRef,
  FilletDetail,
  RotateStatement,
  ShellDetail,
} from '@bushscad/ir';
import { describe, expect, it } from 'vitest';
import { bodyStmt, part as component } from '../fixtures/part-selectors.js';
import { faceChain } from '../fixtures/face-ref-format.js';
import { parseOk } from '../fixtures/parse.js';

describe('parser — details', () => {
  it('parses fillet all edges', () => {
    const ast = parseOk(
      'part plate { sketch b = rect(1,1); obj b = extrude(b, 1); fillet(@b.top.edges, 2); }',
    );
    const c = component(ast, 'plate');
    const f = bodyStmt<FilletDetail>(c, 'fillet');
    expect(f.kind).toBe('fillet');
    expect(faceChain(f.target)).toBe('b.top.edges');
  });

  it('parses top-level fillet details', () => {
    const ast = parseOk(
      'sketch b = rect(1,1); obj b = extrude(b, 1); fillet(@b.top.edges, 2);',
    );
    const f = ast.statements[2] as FilletDetail;
    expect(f.kind).toBe('fillet');
    expect(faceChain(f.target)).toBe('b.top.edges');
  });

  it('parses shell calls at file scope and in nested statement scopes', () => {
    const ast = parseOk(`
      obj global_body = cube([20, 20, 10]);
      shell(global_body, thickness: 1);
      part enclosure {
        obj local_body = cube([20, 20, 10]);
        for index in range(1) {
          if index == 0 { shell(local_body, 1, top); }
        }
      }
    `);
    expect(ast.statements[1].kind).toBe('shell');
    const enclosure = component(ast, 'enclosure');
    const loop = bodyStmt<{
      kind: 'for';
      body: { statements: { kind: string }[] };
    }>(enclosure, 'for');
    const branch = loop.body.statements[0] as {
      kind: 'if';
      then: { statements: { kind: string }[] };
    };
    expect(branch.then.statements[0].kind).toBe('shell');
  });

  it('parses fillet single edge', () => {
    const ast = parseOk(
      'part p { sketch b = rect(1,1); obj b = extrude(b, 1); fillet(@b.top.front_edge, 3); }',
    );
    const c = component(ast, 'p');
    const f = bodyStmt<FilletDetail>(c, 'fillet');
    expect(faceChain(f.target)).toBe('b.top.front_edge');
  });

  it('parses chamfer', () => {
    const ast = parseOk(
      'part p { sketch b = rect(1,1); obj b = extrude(b, 1); chamfer(@b.bottom.edges, 1); }',
    );
    const c = component(ast, 'p');
    const ch = bodyStmt<ChamferDetail>(c, 'chamfer');
    expect(ch.kind).toBe('chamfer');
  });

  it('parses shell no open', () => {
    const ast = parseOk(
      'part p { sketch b = rect(1,1); obj b = extrude(b, 1); shell(b, 1.5); }',
    );
    const c = component(ast, 'p');
    const sh = bodyStmt<ShellDetail>(c, 'shell');
    expect(sh.kind).toBe('shell');
    expect(sh.target).toBe('b');
    expect(sh.openFaces).toHaveLength(0);
  });

  it('parses shell open single face', () => {
    const ast = parseOk(
      'part p { sketch b = rect(1,1); obj b = extrude(b, 1); shell(b, 1.5, open: top); }',
    );
    const c = component(ast, 'p');
    const sh = bodyStmt<ShellDetail>(c, 'shell');
    expect(sh.openFaces).toEqual(['top']);
  });

  it('parses shell open multiple faces', () => {
    const ast = parseOk(
      'part p { sketch b = rect(1,1); obj b = extrude(b, 1); shell(b, 1.5, open: [top, front]); }',
    );
    const c = component(ast, 'p');
    const sh = bodyStmt<ShellDetail>(c, 'shell');
    expect(sh.openFaces).toEqual(['top', 'front']);
  });

  it('parses draft', () => {
    const ast = parseOk(
      'part p { sketch b = rect(1,1); obj b = extrude(b, 1); draft(@b.sides, 2deg); }',
    );
    const c = component(ast, 'p');
    const d = bodyStmt<{ kind: string; angle: unknown }>(c, 'draft');
    expect(d.kind).toBe('draft');
  });

  it('accepts fully positional shell open-face and labeled draft arguments', () => {
    const ast = parseOk(`
      part p {
        obj body = cube([20, 20, 10]);
        shell(target: body, thickness: 1, open: top);
        draft(target: @body.sides, angle: 2deg);
      }
    `);
    const p = component(ast, 'p');
    expect(bodyStmt<ShellDetail>(p, 'shell').openFaces).toEqual(['top']);
    expect(bodyStmt<{ kind: string }>(p, 'draft').kind).toBe('draft');
  });

  it('binds shell and fillet values around optional labels', () => {
    const ast = parseOk(`
      part p {
        obj body = cube([20, 20, 10]);
        shell(open: top, body, 1);
        fillet(radius: 1, @body.top.edges);
      }
    `);
    const p = component(ast, 'p');
    expect(bodyStmt<ShellDetail>(p, 'shell')).toMatchObject({
      target: 'body',
      openFaces: ['top'],
    });
    expect(bodyStmt<FilletDetail>(p, 'fillet').target).toBeDefined();
  });

  it('parses spatial anchors and rotate statements', () => {
    const ast = parseOk(
      'part p { sketch b = rect(1,1); obj b = extrude(b, 1); @top_face = @b.top; rotate b 90deg around top_face.center; }',
    );
    const c = component(ast, 'p');
    const anchor = bodyStmt<AnchorDecl>(c, 'anchor');
    const rotate = bodyStmt<RotateStatement>(c, 'rotate');
    expect(anchor.name).toBe('top_face');
    expect(faceChain(anchor.point as FaceRef)).toBe('b.top');
    expect(rotate.target).toBe('b');
    expect(typeof rotate.around).toBe('object');
    expect(faceChain(rotate.around as FaceRef)).toBe('top_face.center');
  });
});
