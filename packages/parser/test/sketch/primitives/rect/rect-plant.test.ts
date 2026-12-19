import type { RectSide, SketchDecl } from '@bushscad/ir';
import { describe, expect, it } from 'vitest';
import { parseOk, parseErrors } from '../../../fixtures/parse.js';

function parsedSketch(source: string): SketchDecl {
  return parseOk(source).statements[0] as SketchDecl;
}

describe('rectangle plant suffix', () => {
  it.each<RectSide>(['bottom', 'right', 'top', 'left'])(
    'selects the canonical %s side',
    (side) => {
      const sketch = parsedSketch(`sketch plate = rect(40, 20) plant ${side};`);

      expect(sketch.primitive).toMatchObject({ kind: 'rect', plant: side });
    },
  );

  it('selects a rectangle beneath local placement', () => {
    const sketch = parsedSketch(
      'sketch plate = rect(40, 20) at (28, 16) plant bottom;',
    );

    expect(sketch.primitive).toMatchObject({
      kind: 'sketchAt',
      primitive: { kind: 'rect', plant: 'bottom' },
    });
  });

  it('preserves the existing bare polygon plant suffix', () => {
    const sketch = parsedSketch(
      'sketch profile = polygon([(0, 0), (10, 0), (0, 10)]) plant;',
    );

    expect(sketch.primitive).toMatchObject({ kind: 'polygon', plant: true });
  });

  it('rejects plant on a primitive without canonical sides', () => {
    expect(parseErrors('sketch hole = circle(10) plant bottom;')).toContain(
      'plant can only follow polygon sketches or select a rectangle side',
    );
  });

  it('rejects an unknown rectangle side', () => {
    expect(parseErrors('sketch plate = rect(40, 20) plant front;')).toContain(
      "Invalid rectangle plant side 'front'. Expected: bottom, right, top, left",
    );
  });

  it('requires a rectangle side after the plant keyword', () => {
    expect(parseErrors('sketch plate = rect(40, 20) plant;')).toEqual([
      'Rectangle plant requires one of: bottom, right, top, left',
    ]);
    expect(parseErrors('sketch plate = rect(40, 20) plant circle;')).toEqual([
      'Rectangle plant requires one of: bottom, right, top, left',
    ]);
  });
});
