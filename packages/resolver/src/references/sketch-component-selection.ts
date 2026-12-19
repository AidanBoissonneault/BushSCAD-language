import type { FaceRef } from '@bushscad/ir';
import type { ObjectProfile, State } from '../core/types.js';

/** A simple face on a complex sketch should not scan every segment for each
 * reference. Index prefixes only when a selector can address a component. */
function componentNames(profile: ObjectProfile): ReadonlySet<string> {
  if (profile.components) return profile.components;
  const components = new Set<string>();
  for (const name of profile.segments) {
    for (
      let dot = name.indexOf('.');
      dot >= 0;
      dot = name.indexOf('.', dot + 1)
    )
      components.add(name.slice(0, dot));
  }
  profile.components = components;
  return components;
}

/** Only all-name paths below an authored component belong to this lookup.
 * Leave ordinary face syntax to the selector rules, even on the same object. */
export function sketchComponentSelection(
  ref: FaceRef,
  state: State,
): 'member' | { owner: string; component: string; member: string } | null {
  const chain = ref.chain;
  if (chain.length < 3) return null;
  const root = chain[0];
  const component = chain[1];
  if (root.kind !== 'name' || component.kind !== 'name') return null;
  const profile = state.objectProfiles.get(root.value);
  if (!profile || !componentNames(profile).has(component.value)) return null;

  let path = component.value;
  for (let i = 2; i < chain.length; i++) {
    const segment = chain[i];
    if (segment.kind !== 'name') return null;
    path += '.' + segment.value;
  }
  if (profile.segments.has(path)) return 'member';
  return {
    owner: root.value,
    component: component.value,
    member: path.slice(component.value.length + 1),
  };
}
