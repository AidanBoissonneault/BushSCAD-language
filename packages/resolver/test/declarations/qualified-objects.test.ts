import { describe, expect, it } from 'vitest';
import { resolveErrors, resolveOk } from '../core/test-support.js';

describe('qualified object owners', () => {
  it('finds a forward-declared part for a view, dimensions and a joint', () => {
    resolveOk(`
drawing plan {
  view panel.body.top;
  dimension panel.width;
  dimension panel.hole.center to panel.body.left;
}
slider slide(@panel.body.front, @panel.hole.front) { default = 1; }
part panel { obj body = cube(2); obj hole = cube(1); }
`);
  });

  it('reports the full path of each missing drawing object', () => {
    expect(
      resolveErrors(`
drawing plan {
  view arm.panel.top;
  dimension arm.panel.width;
  dimension arm.hole.center to arm.base.left;
}
`),
    ).toEqual([
      "Undefined object 'arm.panel' in drawing view",
      "Undefined object 'arm.panel' in dimension",
      "Undefined object 'arm.hole' in dimension",
      "Undefined object 'arm.base' in dimension",
    ]);
  });

  it('checks joint owners before motion expressions and binds the joint last', () => {
    expect(
      resolveErrors(`
slider slide(@slide.body.front, @box.lid.top) {
  range = (lo)..(hi);
  default = slide;
}
drawing plan { view slide.top; }
`),
    ).toEqual([
      "Undefined object 'slide' in joint sideA",
      "Undefined object 'box' in joint sideB",
      "Undefined variable 'lo'",
      "Undefined variable 'hi'",
      "Undefined variable 'slide'",
    ]);
  });
});
