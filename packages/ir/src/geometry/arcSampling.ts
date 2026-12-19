export type Point2d = readonly [number, number];

/** Profile analysis and sketch editing must sample at the same angles after resolving their own arc centers. */
export function sampleArcAroundCenter2d(
  center: Point2d,
  from: Point2d,
  to: Point2d,
  radius: number,
  clockwise: boolean,
  stepsPerTurn: number,
): [number, number][] {
  const start = Math.atan2(from[1] - center[1], from[0] - center[0]);
  let end = Math.atan2(to[1] - center[1], to[0] - center[0]);
  if (clockwise && end > start) end -= Math.PI * 2;
  if (!clockwise && end < start) end += Math.PI * 2;
  const sweep = end - start;
  const steps = Math.max(
    4,
    Math.ceil((Math.abs(sweep) / (Math.PI * 2)) * stepsPerTurn),
  );
  const points: [number, number][] = [];
  for (let index = 0; index <= steps; index++) {
    const angle = start + (sweep * index) / steps;
    points.push([
      center[0] + Math.cos(angle) * radius,
      center[1] + Math.sin(angle) * radius,
    ]);
  }
  return points;
}
