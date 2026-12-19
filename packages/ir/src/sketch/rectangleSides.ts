import type { RectSide } from '../ast/sketchPrimitives.js';

/** Plant anchors and OCCT side labels need the same counterclockwise endpoint order. */
export function rectangleSideEndpoints(
  width: number,
  height: number,
  side: RectSide,
): [[number, number], [number, number]] {
  const x = width / 2;
  const y = height / 2;
  switch (side) {
    case 'bottom':
      return [
        [-x, -y],
        [x, -y],
      ];
    case 'right':
      return [
        [x, -y],
        [x, y],
      ];
    case 'top':
      return [
        [x, y],
        [-x, y],
      ];
    case 'left':
      return [
        [-x, y],
        [-x, -y],
      ];
  }
}
