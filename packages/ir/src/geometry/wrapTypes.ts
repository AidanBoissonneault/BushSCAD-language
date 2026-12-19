export type WrapPoint = [number, number];

export type EvaluatedWrapOptions = {
  rounded?: number;
  tension?: number;
  tolerance?: number;
};

export const GEOM_EPS = 1e-7;

export function pointDistance(a: WrapPoint, b: WrapPoint): number {
  return Math.hypot(a[0] - b[0], a[1] - b[1]);
}

export function samePoint(a: WrapPoint, b: WrapPoint): boolean {
  return pointDistance(a, b) <= GEOM_EPS;
}

export function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

/** Rounding and flexing must agree on which side of the loop is inside. */
export function signedArea(points: WrapPoint[]): number {
  return (
    points.reduce((sum, point, index) => {
      const next = points[(index + 1) % points.length];
      return sum + point[0] * next[1] - next[0] * point[1];
    }, 0) / 2
  );
}
