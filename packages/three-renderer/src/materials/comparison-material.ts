import * as THREE from 'three';
import type { ComparisonCategory } from '../scene/model-comparison-layer.js';

/** Defines the opaque-common and transparent-change depth policy consistently for all layers. */
export function createComparisonMaterial(
  category: ComparisonCategory,
): THREE.MeshStandardMaterial {
  const colors = { common: '#a0a8b4', added: '#25c96b', removed: '#ec4d56' };
  const changed = category !== 'common';
  return new THREE.MeshStandardMaterial({
    color: colors[category],
    roughness: 0.65,
    transparent: changed,
    opacity: changed ? 0.35 : 1,
    depthWrite: !changed,
    depthTest: true,
    side: THREE.DoubleSide,
    polygonOffset: changed,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });
}
