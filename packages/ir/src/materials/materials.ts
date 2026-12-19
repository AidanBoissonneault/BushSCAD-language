import type {
  MaterialAppearance,
  MaterialContext,
  MaterialTexture,
} from '../shared/ir.js';

export const DEFAULT_MATERIAL_TEXTURE: MaterialTexture = 'printed-plastic';

export const BUILTIN_MATERIALS: MaterialAppearance[] = [
  {
    id: 'blue-anodized-aluminum',
    name: 'blue anodized aluminum',
    color: '#2563EB',
    texture: 'metal',
    roughness: 0.28,
    metalness: 0.75,
  },
  {
    id: 'green-acrylic',
    name: 'green acrylic',
    color: '#16A34A',
    texture: 'translucent',
    roughness: 0.18,
    metalness: 0,
    opacity: 0.72,
  },
  {
    id: 'dark-rubber',
    name: 'dark rubber',
    color: '#1F2937',
    texture: 'rubber',
    roughness: 0.86,
    metalness: 0,
  },

  {
    id: 'pla',
    name: 'PLA',
    color: '#F4F1E8',
    texture: 'fdm-layer',
    roughness: 0.48,
    metalness: 0,
  },
  {
    id: 'matte-pla',
    name: 'matte PLA',
    color: '#6B7280',
    texture: 'matte',
    roughness: 0.82,
    metalness: 0,
  },
  {
    id: 'silk-pla',
    name: 'silk PLA',
    color: '#D946EF',
    texture: 'silk',
    roughness: 0.22,
    metalness: 0.08,
  },
  {
    id: 'petg',
    name: 'PETG',
    color: '#38BDF8',
    texture: 'satin',
    roughness: 0.34,
    metalness: 0,
  },
  {
    id: 'abs',
    name: 'ABS',
    color: '#F97316',
    texture: 'satin',
    roughness: 0.46,
    metalness: 0,
  },
  {
    id: 'asa',
    name: 'ASA',
    color: '#64748B',
    texture: 'matte',
    roughness: 0.58,
    metalness: 0,
  },
  {
    id: 'tpu',
    name: 'TPU',
    color: '#111827',
    texture: 'rubber',
    roughness: 0.78,
    metalness: 0,
  },
  {
    id: 'nylon',
    name: 'nylon',
    color: '#F2E7D2',
    texture: 'matte',
    roughness: 0.66,
    metalness: 0,
  },
  {
    id: 'polycarbonate',
    name: 'polycarbonate',
    color: '#D1F3FF',
    texture: 'translucent',
    roughness: 0.22,
    metalness: 0,
    opacity: 0.62,
  },
  {
    id: 'standard-resin',
    name: 'standard resin',
    color: '#94A3B8',
    texture: 'gloss',
    roughness: 0.18,
    metalness: 0,
  },
  {
    id: 'clear-resin',
    name: 'clear resin',
    color: '#E0F2FE',
    texture: 'clear',
    roughness: 0.04,
    metalness: 0,
    opacity: 0.34,
  },
  {
    id: 'tough-resin',
    name: 'tough resin',
    color: '#F59E0B',
    texture: 'gloss',
    roughness: 0.24,
    metalness: 0,
  },
  {
    id: 'flexible-resin',
    name: 'flexible resin',
    color: '#334155',
    texture: 'rubber',
    roughness: 0.62,
    metalness: 0,
  },
  {
    id: 'sls-nylon',
    name: 'SLS nylon',
    color: '#F8FAFC',
    texture: 'powder',
    roughness: 0.9,
    metalness: 0,
  },
  {
    id: 'carbon-fiber-filled',
    name: 'carbon-fiber filled',
    color: '#171717',
    texture: 'fiber',
    roughness: 0.72,
    metalness: 0.02,
  },
  {
    id: 'glass-fiber-filled',
    name: 'glass-fiber filled',
    color: '#CBD5E1',
    texture: 'fiber',
    roughness: 0.7,
    metalness: 0,
  },
  {
    id: 'wood-filled',
    name: 'wood-filled',
    color: '#A16207',
    texture: 'wood',
    roughness: 0.74,
    metalness: 0,
  },
  {
    id: 'metal-filled',
    name: 'metal-filled',
    color: '#9CA3AF',
    texture: 'metal',
    roughness: 0.34,
    metalness: 0.45,
  },
  {
    id: 'marble-pla',
    name: 'marble PLA',
    color: '#E5E7EB',
    texture: 'marble',
    roughness: 0.5,
    metalness: 0,
  },
  {
    id: 'glitter-pla',
    name: 'glitter PLA',
    color: '#7C3AED',
    texture: 'glitter',
    roughness: 0.38,
    metalness: 0.12,
  },
  {
    id: 'glow-pla',
    name: 'glow PLA',
    color: '#D9F99D',
    texture: 'glow',
    roughness: 0.42,
    metalness: 0,
  },
];

/** Assignments belong to one evaluation even when the built-in catalog is shared. */
export function emptyMaterialContext(): MaterialContext {
  return { assignments: [], catalog: BUILTIN_MATERIALS };
}

/** Display names and hyphenated IDs must resolve to the same lookup key. */
export function normalizeMaterialKey(value: string): string {
  return value
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '');
}

/** The exact key must come first because fallback lookup uses spelling order. */
export function materialKeyVariants(value: string): string[] {
  const key = normalizeMaterialKey(value);
  const variants = [key];

  if (key.endsWith('ies') && key.length > 3)
    variants.push(`${key.slice(0, -3)}y`);
  if (key.endsWith('s') && key.length > 1) variants.push(key.slice(0, -1));
  if (key === 'feet') variants.push('foot');

  if (key.endsWith('y') && key.length > 1)
    variants.push(`${key.slice(0, -1)}ies`);
  if (!key.endsWith('s')) variants.push(`${key}s`);
  if (key === 'foot') variants.push('feet');

  return variants;
}

/** Catalog order breaks ties between matching display names and IDs. */
export function findMaterialByName(
  catalog: MaterialAppearance[],
  nameOrId: string,
): MaterialAppearance | null {
  const key = normalizeMaterialKey(nameOrId);
  return (
    catalog.find(
      (material) =>
        normalizeMaterialKey(material.id) === key ||
        normalizeMaterialKey(material.name) === key,
    ) ?? null
  );
}

/** Exact overrides are last-wins, but inferred spellings retain the first assignment. */
function indexAssignments(assignments: MaterialContext['assignments']) {
  const exact = new Map<string, MaterialAppearance>();
  const byVariant = new Map<string, MaterialAppearance>();
  for (const assignment of assignments) {
    const variants = materialKeyVariants(assignment.target);
    exact.set(variants[0], assignment.material);
    for (const variant of variants) {
      if (!byVariant.has(variant)) byVariant.set(variant, assignment.material);
    }
  }
  return { exact, byVariant };
}

/** A candidate's spelling variants take priority over exact matches in outer scopes. */
export function findAssignedMaterial(
  context: MaterialContext,
  candidates: string[],
): MaterialAppearance | null {
  const { assignments } = context;
  if (!assignments.length || !candidates.length) return null;

  // A direct object override wins before any scope or spelling fallback.
  const first = normalizeMaterialKey(candidates[0]);
  for (let i = assignments.length - 1; i >= 0; i--) {
    const { target, material } = assignments[i];
    if (normalizeMaterialKey(target) === first) return material;
  }

  const { exact, byVariant } = indexAssignments(assignments);
  for (const candidate of candidates) {
    const variants = materialKeyVariants(candidate);
    const exactMatch = exact.get(variants[0]);
    if (exactMatch) return exactMatch;

    for (const variant of variants) {
      const match = byVariant.get(variant);
      if (match) return match;
    }
  }

  return null;
}

/** Raw colors need stable IDs and a default finish to share the material rendering path. */
export function colorMaterial(color: string): MaterialAppearance {
  const normalized = color.startsWith('#')
    ? color.toUpperCase()
    : `#${color.toUpperCase()}`;
  return {
    id: `color-${normalized.slice(1).toLowerCase()}`,
    name: normalized,
    color: normalized,
    texture: DEFAULT_MATERIAL_TEXTURE,
    roughness: 0.48,
    metalness: 0,
  };
}
