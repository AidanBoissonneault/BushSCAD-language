import { describe, expect, it } from 'vitest';
import type { IRCut } from '@bushscad/ir';
import { evalOps } from '../core/test-support.js';

describe('M40 optional keyword argument evaluation', () => {
  it('evaluates shorthand and mixed built-in value arguments', () => {
    const ops = evalOps(`
part p {
  sketch base = rect(width: 60, height: 40);
  obj base = extrude(base, depth: 10);
  sketch hole = circle(d: 4);
  obj hole = cut(hole, depth: 2 , @base.top(10, y: 15));
  for i in range(count: 2, step: 1) {
    sketch repeat = circle(1);
    obj repeat = cut(repeat, 1 , @base.top(i, 1));
  }
}`);

    const cuts = ops.filter((op): op is IRCut => op.kind === 'cut');
    expect(cuts).toHaveLength(3);
    expect(cuts[0]).toMatchObject({
      depth: 2,
      from: { offsetX: 10, offsetY: 15 },
    });
    expect(cuts.slice(1).map((cut) => cut.from.offsetX)).toEqual([0, 1]);
  });
});
