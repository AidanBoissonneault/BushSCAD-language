import { describe, expect, it } from 'vitest';
import { resolveErrors, resolveOk } from '../core/test-support.js';

describe('sketch component aliases', () => {
  it('keeps both ends of a long Boolean sketch selectable without overflowing the stack', () => {
    const pieces = Array.from(
      { length: 8000 },
      (_, i) => `rect(1,2) as item${i}`,
    );
    expect(
      resolveErrors(`
sketch profile = ${pieces.join(' + ')};
obj body = extrude(profile,1);
fillet(@body.item0.left,1);
fillet(@body.item7999.top,1);
fillet(@body.item7999.invalid,1);
`),
    ).toEqual([
      "Unknown member 'invalid' on sketch component 'item7999' of object 'body'",
    ]);
  });

  it('retains inherited names through empty operands and isolates the source', () => {
    expect(
      resolveErrors(`
sketch source = rect(1,2) as basePlate;
sketch other = rect(3,2) as tab;
sketch both = source + (other + circle(1));
obj joined = extrude(both,1);
obj original = extrude(source,1);
fillet(@joined.tab.right,1);
fillet(@joined.basePlate.top,1);
fillet(@original.tab.right,1);
`),
    ).toEqual(["Unknown named face 'tab' on object 'original'"]);
  });

  it('exposes only completed operands to an inline selector on the same sketch', () => {
    expect(
      resolveErrors(`
sketch joined = rect(3,2) as plate +
  rect(@extrude(joined,2).plate.left, (@extrude(joined,2).tab.left)) as tab;
obj full = extrude(joined,1);
fillet(@full.plate.left,1);
fillet(@full.tab.left,1);
`),
    ).toEqual(["Unknown named face 'tab' on inline object operation"]);
  });

  it('distinguishes a bad nested path from a similar but unknown component', () => {
    const errors = resolveErrors(`
sketch profile = (rect(3,2) as leaf) as groupA + rect(2,3) as item;
obj thing = extrude(profile,1);
fillet(@thing.groupA.leaf.top,1);
fillet(@thing.groupA.leaf.bad,1);
fillet(@thing.group.top,1);
`);
    expect(errors).toEqual([
      "Unknown member 'leaf.bad' on sketch component 'groupA' of object 'thing'",
      "Unknown named face 'group' on object 'thing'",
    ]);
  });

  it('keeps a variable selector ahead of a matching component name', () => {
    resolveOk(`
sketch profile = rect(3,2) as caps;
obj thing = extrude(profile,1);
var caps = [top,bottom];
fillet(@thing.caps.edges,1);
`);
  });

  it('isolates component names when a child file rebinds the object', () => {
    const errors = resolveErrors(
      `
sketch profile = rect(3,2) as item;
obj thing = extrude(profile,1);
fillet(@thing.item.left,1);
import './child.bscd';
fillet(@thing.item.top,1);
`,
      () => `
sketch s = rect(3,3) as second;
obj thing = extrude(s,1);
fillet(@thing.item.top,1);
fillet(@thing.second.top,1);
`,
    );
    expect(errors).toEqual(["Unknown named face 'item' on object 'thing'"]);
  });

  it('resolves rectangle defaults directly and in edge intersections', () => {
    resolveOk(`
part aliases {
  sketch crossed = rect(60, 20) as horizontal + rect(20, 60) as vertical;
  obj body = extrude(crossed, 8);
  chamfer(@body.horizontal.bottom, 1);
  fillet(@body.(horizontal.top, vertical.right)[0], 2);
}
`);
  });

  it('diagnoses an unknown member below a known component', () => {
    const errors = resolveErrors(`
part aliases {
  sketch crossed = rect(60, 20) as horizontal + rect(20, 60) as vertical;
  obj body = extrude(crossed, 8);
  fillet(@body.horizontal.diagonal, 1);
}
`);

    expect(errors).toContain(
      "Unknown member 'diagonal' on sketch component 'horizontal' of object 'body'",
    );
  });

  it('reports a duplicate parent before its qualified child', () => {
    expect(
      resolveErrors(
        'sketch paired = (rect(1,2) as edge) as groupA + (rect(2,3) as edge) as groupA;',
      ),
    ).toEqual([
      "Duplicate sketch component alias 'groupA'",
      "Duplicate sketch component alias 'groupA.edge'",
    ]);
  });

  it('reports each right-side alias once per conflicting branch, relative to that branch', () => {
    expect(
      resolveErrors(`
sketch paired = (
  (rect(bad,1) as same + rect(2,3) as same) as groupA +
  (rect(1,2) as same + rect(3,1) as same) as groupA
) as outerGroup;
`),
    ).toEqual([
      "Duplicate sketch component alias 'groupA'",
      "Duplicate sketch component alias 'groupA.same'",
      "Duplicate sketch component alias 'groupA.same'",
      "Duplicate sketch component alias 'same'",
      "Undefined variable 'bad'",
      "Duplicate sketch component alias 'same'",
    ]);
  });

  it('diagnoses duplicate aliases across Boolean branches', () => {
    const errors = resolveErrors(`
sketch crossed = rect(60, 20) as bar + rect(20, 60) as bar;
`);

    expect(errors).toContain("Duplicate sketch component alias 'bar'");
  });
});
