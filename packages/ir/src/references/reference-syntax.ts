export const REFERENCE_FACE_DIRECTIONS = [
  'top',
  'bottom',
  'front',
  'back',
  'left',
  'right',
] as const;

export type ReferenceFaceDirection = (typeof REFERENCE_FACE_DIRECTIONS)[number];

const REFERENCE_FACE_DIRECTION_SET = new Set<string>(REFERENCE_FACE_DIRECTIONS);
const EDGE_ALIASES = new Map<string, ReferenceFaceDirection>(
  REFERENCE_FACE_DIRECTIONS.map((direction) => [
    `${direction}_edge`,
    direction,
  ]),
);
const REFERENCE_QUALIFIERS = new Set(['inner', 'outer']);
const REFERENCE_SUB_REFS = new Set(['edges', 'center', 'perimeter']);
const RESERVED_PRIMARY_SEGMENTS = new Set([
  ...REFERENCE_FACE_DIRECTIONS,
  'face',
  'side',
  'sides',
  'curved',
  'world',
  'width',
  'height',
  'length',
  'area',
  'normal',
  'x',
  'y',
  ...REFERENCE_SUB_REFS,
]);
const REMOVED_SELECTOR_CALLS = new Set(['side', 'corner', 'edge', 'face']);
const CORNER_ALIASES = new Set([
  'front_left',
  'front_right',
  'back_left',
  'back_right',
  'top_left',
  'top_right',
  'bottom_left',
  'bottom_right',
]);

export type NormalizeReferenceOptions = {
  relativeObjectName?: string | null;
};

/** Legacy labels remain valid internally even though the parser rejects their call syntax. */
export function isRemovedReferenceSelectorCall(name: string): boolean {
  return REMOVED_SELECTOR_CALLS.has(name);
}

export function isReferenceFaceDirection(
  name: string,
): name is ReferenceFaceDirection {
  return REFERENCE_FACE_DIRECTION_SET.has(name);
}

export function isReferenceCornerAlias(name: string): boolean {
  return CORNER_ALIASES.has(name);
}

/** Only built-in directions reserve the edge suffix, leaving user names available. */
export function referenceEdgeAliasTarget(
  name: string,
): ReferenceFaceDirection | null {
  return EDGE_ALIASES.get(name) ?? null;
}

/** The bridge expects explicit face and edge segments even when the source uses shorthand. */
export function normalizeReferenceParts(
  parts: string[],
  options: NormalizeReferenceOptions = {},
): string[] {
  const root = options.relativeObjectName;
  const rooted = root ? normalizeRelativeReferenceRoot(parts, root) : parts;
  const index = REFERENCE_QUALIFIERS.has(rooted[1]) ? 2 : 1;
  return normalizeFeatureAliases(rooted, index);
}

/** Serialized labels must follow the same alias rules as parsed references. */
export function normalizeReferenceLabel(
  label: string,
  options: NormalizeReferenceOptions = {},
): string {
  return normalizeReferenceParts(label.split('.'), options).join('.');
}

/** A named feature needs an explicit face root when the object is implicit. */
function normalizeRelativeReferenceRoot(
  parts: string[],
  relativeObjectName: string,
): string[] {
  const first = parts[0];
  if (!first) return parts;
  if (isRelativeObjectFaceSegment(first)) return [relativeObjectName, ...parts];
  if (parts.length >= 2) return [relativeObjectName, 'face', ...parts];
  return parts;
}

function isRelativeObjectFaceSegment(segment: string): boolean {
  return (
    isReferenceFaceDirection(segment) ||
    segment === 'curved' ||
    REFERENCE_SUB_REFS.has(segment) ||
    referenceEdgeAliasTarget(segment) !== null ||
    isReferenceCornerAlias(segment)
  );
}

function needsFacePrefix(part: string): boolean {
  return (
    Boolean(part) &&
    !RESERVED_PRIMARY_SEGMENTS.has(part) &&
    !isReferenceCornerAlias(part) &&
    !referenceEdgeAliasTarget(part)
  );
}

/** Explicit selector names stay literal, including names that look like aliases. */
function normalizeFeatureAliases(parts: string[], primary: number): string[] {
  const normalized: string[] = [];
  for (let index = 0; index < parts.length; index++) {
    const part = parts[index];
    if (index === primary && needsFacePrefix(part)) {
      normalized.push('face', part);
      continue;
    }
    const previous = normalized.at(-1);
    if (previous === 'corner' || previous === 'edge' || previous === 'face') {
      normalized.push(part);
      continue;
    }
    const edgeTarget = referenceEdgeAliasTarget(part);
    if (edgeTarget) {
      normalized.push('edge', edgeTarget);
    } else if (isReferenceCornerAlias(part)) {
      normalized.push('corner', part);
    } else {
      normalized.push(part);
    }
  }
  return normalized;
}
