import type { State } from '../core/types.js';

/** Copy inherited names so a derived profile cannot modify its source. */
export function inheritSketchSegmentNames(
  targetSketch: string,
  sourceSketch: string,
  state: State,
): void {
  const sourceNames = state.profileSketchSegments.get(sourceSketch);
  if (!sourceNames) return;
  const names = new Set(state.profileSketchSegments.get(targetSketch));
  for (const name of sourceNames) names.add(name);
  state.profileSketchSegments.set(targetSketch, names);
}
