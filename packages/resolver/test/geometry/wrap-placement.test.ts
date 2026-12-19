import { describe, expect, it } from 'vitest';
import { resolveErrors } from '../core/test-support.js';

describe('curved wrap placement syntax', () => {
  it('checks the profile, depth and placement before the wrap restriction', () => {
    expect(
      resolveErrors('obj test = extrude(sk,dep,@absent.top(wrap));'),
    ).toEqual([
      "Undefined sketch 'sk' in extrude",
      "Undefined variable 'dep'",
      "Undefined reference 'absent'",
      'wrap:true requires a .curved face target',
    ]);
  });

  it('reports one wrap restriction for a group of invalid targets', () => {
    expect(
      resolveErrors(`
obj thing = cube(1);
obj rib = extrude(rect(2,2),2,@thing.[top,bottom](wrap));
`),
    ).toEqual(['wrap:true requires a .curved face target']);
  });

  it('resolves wrap on curved face placements', () => {
    expect(
      resolveErrors(`
part p {
    sketch profile = circle(5);
    obj cyl = extrude(profile, 10);
    obj label = cut(profile, 0.5, @cyl.curved(0deg, wrap));
}
`),
    ).toHaveLength(0);
  });

  it('reports wrap on non-curved face placements', () => {
    expect(
      resolveErrors(`
part p {
    sketch profile = circle(5);
    obj body = extrude(profile, 10);
    obj rib = extrude(profile, 1, @body.top(wrap));
}
`),
    ).toContain('wrap:true requires a .curved face target');
  });
});
