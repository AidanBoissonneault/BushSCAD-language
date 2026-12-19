import type { IREllipseSegment, IRLineSegment } from '../../src/index.js';

export function ellipse(
  center: [number, number],
  radiusX: number,
  radiusY: number,
): IREllipseSegment {
  const seam: [number, number] = [center[0] + radiusX, center[1]];
  return {
    kind: 'ellipse',
    name: 'ellipse',
    center,
    radiusX,
    radiusY,
    from: seam,
    to: seam,
    startAngle: 0,
    endAngle: Math.PI * 2,
    clockwise: false,
    full: true,
  };
}

export function line(
  from: [number, number],
  to: [number, number],
): IRLineSegment {
  return { kind: 'line', name: 'line', from, to };
}
