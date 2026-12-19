import {
  detectProfileLoops,
  profileSegmentsAreClosed,
  type IRProfileSegment,
} from '../../src/index.js';
import { describe, expect, it } from 'vitest';

describe('profile segment closure', () => {
  it('ignores construction gaps without counting a disconnected open chain', () => {
    const edge: IRProfileSegment = {
      kind: 'line',
      name: 'base',
      from: [-10, 0],
      to: [10, 0],
    };
    const guide: IRProfileSegment = {
      kind: 'line',
      name: 'guide',
      from: [0, 0],
      to: [0, 4],
      construction: true,
    };
    const cap = arc('cap', [10, 0], [-10, 0]);
    const closed = [edge, guide, cap];
    expect(profileSegmentsAreClosed(closed)).toBe(true);
    const withGap = [{ ...guide, construction: false }, ...closed];
    expect(profileSegmentsAreClosed(withGap)).toBe(false);
    expect(detectProfileLoops(withGap)).toEqual(detectProfileLoops(closed));
  });

  it('accepts a shuffled full-circle arc loop', () => {
    expect(
      profileSegmentsAreClosed([
        arc('bottom-left', [-10, 0], [0, -10]),
        arc('top-right', [10, 0], [0, 10]),
        arc('bottom-right', [0, -10], [10, 0]),
        arc('top-left', [0, 10], [-10, 0]),
      ]),
    ).toBe(true);
  });

  it('rejects a shuffled arc chain with a gap', () => {
    expect(
      profileSegmentsAreClosed([
        arc('bottom-left', [-10, 0], [0, -10]),
        arc('top-right', [10, 0], [0, 10]),
        arc('bottom-right', [0, -9], [10, 0]),
        arc('top-left', [0, 10], [-10, 0]),
      ]),
    ).toBe(false);
  });
});

function arc(
  name: string,
  from: [number, number],
  to: [number, number],
): IRProfileSegment {
  return { kind: 'arc', name, from, to, radius: 10, clockwise: false };
}
