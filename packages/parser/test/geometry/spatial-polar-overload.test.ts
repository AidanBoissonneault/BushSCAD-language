import { describe, expect, it } from 'vitest';
import type { FaceRef, PartDecl, PlaceStatement, PosRef } from '@bushscad/ir';
import { parsePart } from '../fixtures/parse.js';
import { bodyStmt } from '../fixtures/part-selectors.js';
function placeTarget(part: PartDecl, index = 0): PosRef {
  const target = bodyStmt<PlaceStatement>(part, 'place', index).target;
  if (!target || target.kind !== 'pos') throw new Error('expected pos target');
  return target;
}

function anchorFace(target: PosRef): FaceRef {
  if (Array.isArray(target.anchor)) throw new Error('expected face anchor');
  return target.anchor;
}

describe('spatial reference offsets', () => {
  it('parses Cartesian and polar offsets on work-origin directions', () => {
    const part = parsePart(`
part p {
  place(child, @origin.top(x: 3, y: -4));
  place(child, @origin.left(5, 45deg));
}`);

    const cartesian = placeTarget(part, 0);
    const polar = placeTarget(part, 1);

    expect(
      anchorFace(cartesian).chain.map((segment) =>
        segment.kind === 'name' ? segment.value : '',
      ),
    ).toEqual(['origin', 'top']);
    expect(cartesian.x?.kind).toBe('number');
    expect(cartesian.y?.kind).toBe('unary');
    expect(
      anchorFace(polar).chain.map((segment) =>
        segment.kind === 'name' ? segment.value : '',
      ),
    ).toEqual(['origin', 'left']);
    expect(polar.radius?.kind).toBe('number');
    expect(polar.angle?.kind).toBe('unit');
  });

  it('parses center alias positional arguments as x and y', () => {
    const part = parsePart(`
part p {
  sketch base = rect(1, 1);
  obj base = extrude(base, 1);
  @base_center = @base.top.center;
  place(child, @base_center(60, 18));
}`);

    const target = placeTarget(part);
    expect(target.x?.kind).toBe('number');
    expect(target.y?.kind).toBe('number');
    expect(target.radius).toBeUndefined();
    expect(target.angle).toBeUndefined();
  });

  it('keeps non-center positional spatial arguments as x and y', () => {
    const part = parsePart(`
part p {
  sketch base = rect(1, 1);
  obj base = extrude(base, 1);
  place(child, @base.top(10, 15));
}`);

    const target = placeTarget(part);
    expect(target.x?.kind).toBe('number');
    expect(target.y?.kind).toBe('number');
    expect(target.radius).toBeUndefined();
    expect(target.angle).toBeUndefined();
  });

  it('parses direct center positional arguments as x and y', () => {
    const part = parsePart(`
part p {
  sketch base = rect(1, 1);
  obj base = extrude(base, 1);
  place(child, @base.top.center(60, 18));
}`);

    const target = placeTarget(part);
    expect((target.anchor as FaceRef).chain.at(-1)).toMatchObject({
      kind: 'name',
      value: 'center',
    });
    expect(target.x?.kind).toBe('number');
    expect(target.y?.kind).toBe('number');
  });

  it('keeps polar offsets available through named arguments', () => {
    const part = parsePart(`
part p {
  sketch base = rect(1, 1);
  obj base = extrude(base, 1);
  place(child, @base.top.center(radius: 60, angle: 180deg));
}`);

    const target = placeTarget(part);
    expect(target.radius?.kind).toBe('number');
    expect(target.angle?.kind).toBe('unit');
    expect(target.x).toBeUndefined();
    expect(target.y).toBeUndefined();
  });

  it('accepts unlabeled polar offsets on center anchors', () => {
    const part = parsePart(`
part p {
  sketch base = rect(1, 1);
  obj base = extrude(base, 1);
  place(child, @base.top.center(20, 45deg));
}`);

    const target = placeTarget(part);
    expect(target.radius?.kind).toBe('number');
    expect(target.angle?.kind).toBe('unit');
    expect(target.x).toBeUndefined();
    expect(target.y).toBeUndefined();
  });

  it('accepts positional polar and surface offsets without labels', () => {
    const part = parsePart(`
part p {
  sketch base = rect(1, 1);
  obj base = extrude(base, 1);
  place(child, @base.top(10, 15, 20, 45deg, 2));
}`);

    const target = placeTarget(part);
    expect(target.x?.kind).toBe('number');
    expect(target.y?.kind).toBe('number');
    expect(target.radius?.kind).toBe('number');
    expect(target.angle?.kind).toBe('unit');
    expect(target.offset?.kind).toBe('number');
  });
});
