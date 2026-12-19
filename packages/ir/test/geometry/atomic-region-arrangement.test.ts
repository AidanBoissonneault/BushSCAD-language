import {
  detectAtomicRegions,
  detectProfileLoops,
  sampleCellsForRegion,
} from '../../src/index.js';
import { ellipse, line } from '../fixtures/conicSegments.js';
import type { IRProfileLoop } from '../../src/geometry/profileRegions.js';
import { exactConicIntersections } from '../../src/geometry/atomic-region-arrangement.js';
import { describe, expect, it } from 'vitest';

describe('exact profile loop intersections', () => {
  it('returns null when neither loop contains an ellipse', () => {
    expect(
      exactConicIntersections(loop([line([-2, 0], [2, 0])]), loop([])),
    ).toBeNull();
  });

  it('collects ellipse crossings against line segments', () => {
    const intersections = exactConicIntersections(
      loop([ellipse([0, 0], 10, 5)]),
      loop([line([-20, 0], [20, 0])]),
    );

    expect(intersections).toEqual([
      [-10, 0],
      [10, 0],
    ]);
  });

  it('omits coincident conics that have no discrete crossing points', () => {
    const circle = ellipse([0, 0], 10, 5);
    expect(
      exactConicIntersections(loop([circle]), loop([{ ...circle }])),
    ).toEqual([]);
  });
});

function loop(segments: IRProfileLoop['segments']): IRProfileLoop {
  return {
    id: 'loop',
    segments,
    segmentNames: segments.map((segment) => segment.name),
    samplePoints: [],
    area: 0,
  };
}

it('keeps body names and cell ownership stable across overlapping boxes', () => {
  const box = (x: number) => [
    line([x, 0], [x + 4, 0]),
    line([x + 4, 0], [x + 4, 4]),
    line([x + 4, 4], [x, 4]),
    line([x, 4], [x, 0]),
  ];
  const loops = detectProfileLoops([...box(0), ...box(2)]);
  const regions = detectAtomicRegions(loops);
  expect(
    regions.map((r) => [r.id, r.includeLoopIds, r.samplePoint, r.area]),
  ).toEqual([
    ['body_1', ['body_1'], [1, 2], 8],
    ['body_2', ['body_1', 'body_2'], [3, 2], 8],
    ['body_3', ['body_2'], [5, 2], 8],
  ]);
  for (const region of regions)
    expect(region.sampleCells).toEqual(
      sampleCellsForRegion(loops, region.includeLoopIds),
    );
});
