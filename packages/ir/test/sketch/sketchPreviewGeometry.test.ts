import { expect, it } from 'vitest';
import {
  sketchArcPolyline,
  sketchBoundsFromPoints,
  sketchPreviewPrimitiveBounds,
  sketchSegmentsToLinePoints,
  type IRArcSegment,
} from '../../src/index.js';

const arc: IRArcSegment = {
  name: 'cap',
  kind: 'arc',
  from: [-1, 0],
  to: [1, 0],
  clockwise: true,
  radius: 1,
};

it('frames the sampled arc and the line endpoints in the same viewport', () => {
  const bounds = sketchPreviewPrimitiveBounds({
    kind: 'profile',
    segments: [arc, { name: 'leg', kind: 'line', from: [1, 0], to: [3, -2] }],
  });
  expect(bounds).toEqual(
    sketchBoundsFromPoints([...sketchArcPolyline(arc), [3, -2]]),
  );
  expect(bounds.maxY).toBe(1);
  expect(sketchArcPolyline({ ...arc, radius: 0.1 })).toEqual([
    arc.from,
    arc.to,
  ]);
});

it('keeps an empty viewport finite and emits independent line pairs', () => {
  expect(
    sketchPreviewPrimitiveBounds({ kind: 'profile', segments: [] }),
  ).toEqual({
    minX: 0,
    maxX: 0,
    minY: 0,
    maxY: 0,
    width: 0,
    height: 0,
  });
  expect(sketchSegmentsToLinePoints([])).toEqual([]);
  expect(
    sketchSegmentsToLinePoints([
      [0, 1],
      [2, 3],
      [4, 5],
    ]),
  ).toEqual([0, 1, 0, 2, 3, 0, 2, 3, 0, 4, 5, 0]);
});
