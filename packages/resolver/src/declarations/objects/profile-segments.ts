import type { SketchInput } from '@bushscad/ir';
import { getSketchSegmentNames } from '../../sketch/sketch-segment-names.js';
import type { State } from '../../core/types.js';

/** Profile bindings are snapshots. The sketch resolver replaces its sets
 * rather than mutating them, so a single source can be shared safely. */
export function registerObjectProfileSegments(
  name: string,
  input: SketchInput | SketchInput[],
  state: State,
): void {
  const segments = Array.isArray(input)
    ? mergedSegments(input, state)
    : sketchSegments(input, state);
  if (segments?.size) state.objectProfiles.set(name, { segments });
}

/** Selecting specific bodies keeps the source sketch's segment names. An
 * inline primitive has no named sketch from which to inherit members. */
function sketchSegments(
  input: SketchInput,
  state: State,
): ReadonlySet<string> | undefined {
  switch (input.kind) {
    case 'namedSketch':
      return getSketchSegmentNames(input.name, state);
    case 'namedSketchBody':
    case 'sketchBodyList':
      return getSketchSegmentNames(input.sketchName, state);
    case 'sketchList':
      return mergedSegments(input.items, state);
    case 'inlineSketch':
      return undefined;
  }
}

/** Only a second distinct non-empty profile requires an owned union. Keep
 * insertion order and never add a sibling's labels to the source sketch. */
function mergedSegments(
  inputs: SketchInput[],
  state: State,
): ReadonlySet<string> | undefined {
  let first: ReadonlySet<string> | undefined;
  let merged: Set<string> | undefined;
  for (const input of inputs) {
    const segments = sketchSegments(input, state);
    if (!segments?.size || segments === first) continue;
    if (!first) {
      first = segments;
      continue;
    }
    merged ??= new Set(first);
    for (const name of segments) merged.add(name);
  }
  return merged ?? first;
}
