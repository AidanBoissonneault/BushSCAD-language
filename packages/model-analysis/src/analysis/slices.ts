/**
 * @author Aidan Boissonneault
 * @file slices.ts
 * @purpose Provides slices behavior for the analysis in model analysis package.
 * @last-edited October 6, 2026
 */

import type { MeshData } from '@bushscad/ir';
import type { Bounds3, SliceSample, SliceWarning } from '../types/types.js';
import { meshKey } from './meshAccess.js';

/** Running bounds and centroid totals for one horizontal slice. */
type SliceAccumulator = {
  minX: number;
  minY: number;
  minZ: number;
  maxX: number;
  maxY: number;
  maxZ: number;
  sumX: number;
  sumY: number;
  sumZ: number;
  pointCount: number;
};

/**
 * Samples horizontal sections through a mesh.
 * Loft regressions show up as abrupt cross-section changes, missing contours,
 * or shifted centroids before they are obvious in a single shaded view.
 */
export function analyzeSlices(mesh: MeshData, count = 9): SliceSample[] {
  const { minZ, maxZ } = indexedMeshZBounds(mesh);
  if (!Number.isFinite(minZ) || maxZ <= minZ) return [];

  return Array.from({ length: count }, (_, index) => {
    const z = minZ + ((maxZ - minZ) * (index + 1)) / (count + 1);
    return sampleMeshAtZ(mesh, z);
  });
}

/** Reads indexed triangle bounds without allocating a second list of vertices. */
function indexedMeshZBounds(mesh: MeshData): { minZ: number; maxZ: number } {
  let minZ = Infinity;
  let maxZ = -Infinity;
  for (let offset = 0; offset + 2 < mesh.indices.length; offset += 3) {
    for (let corner = 0; corner < 3; corner++) {
      const vertexOffset = (mesh.indices[offset + corner] ?? 0) * 3 + 2;
      const z = mesh.vertices[vertexOffset] ?? 0;
      minZ = Math.min(minZ, z);
      maxZ = Math.max(maxZ, z);
    }
  }
  return { minZ, maxZ };
}

/** Accumulates one mesh section while visiting indexed triangles in place. */
function sampleMeshAtZ(mesh: MeshData, z: number): SliceSample {
  const accumulator: SliceAccumulator = {
    minX: Infinity,
    minY: Infinity,
    minZ: Infinity,
    maxX: -Infinity,
    maxY: -Infinity,
    maxZ: -Infinity,
    sumX: 0,
    sumY: 0,
    sumZ: 0,
    pointCount: 0,
  };
  for (let offset = 0; offset + 2 < mesh.indices.length; offset += 3) {
    const a = mesh.indices[offset] ?? 0;
    const b = mesh.indices[offset + 1] ?? 0;
    const c = mesh.indices[offset + 2] ?? 0;
    addIndexedIntersection(mesh, a, b, z, accumulator);
    addIndexedIntersection(mesh, b, c, z, accumulator);
    addIndexedIntersection(mesh, c, a, z, accumulator);
  }
  return sampleFromAccumulator(z, accumulator);
}

/** Adds an edge/plane intersection to bounds and centroid totals. */
function addIndexedIntersection(
  mesh: MeshData,
  indexA: number,
  indexB: number,
  z: number,
  accumulator: SliceAccumulator,
): void {
  const offsetA = indexA * 3;
  const offsetB = indexB * 3;
  const ax = mesh.vertices[offsetA] ?? 0;
  const ay = mesh.vertices[offsetA + 1] ?? 0;
  const az = mesh.vertices[offsetA + 2] ?? 0;
  const bx = mesh.vertices[offsetB] ?? 0;
  const by = mesh.vertices[offsetB + 1] ?? 0;
  const bz = mesh.vertices[offsetB + 2] ?? 0;
  const t = edgeIntersectionParameter(az, bz, z);
  if (t === null) return;

  const x = ax + (bx - ax) * t;
  const y = ay + (by - ay) * t;
  const pointZ = az + (bz - az) * t;
  accumulator.minX = Math.min(accumulator.minX, x);
  accumulator.minY = Math.min(accumulator.minY, y);
  accumulator.minZ = Math.min(accumulator.minZ, pointZ);
  accumulator.maxX = Math.max(accumulator.maxX, x);
  accumulator.maxY = Math.max(accumulator.maxY, y);
  accumulator.maxZ = Math.max(accumulator.maxZ, pointZ);
  accumulator.sumX += x;
  accumulator.sumY += y;
  accumulator.sumZ += pointZ;
  accumulator.pointCount += 1;
}

/** Returns the interpolation parameter only when an edge crosses the slice. */
function edgeIntersectionParameter(
  az: number,
  bz: number,
  z: number,
): number | null {
  const dzA = az - z;
  const dzB = bz - z;
  if ((dzA === 0 && dzB === 0) || dzA * dzB > 0) return null;
  const denominator = bz - az;
  if (Math.abs(denominator) <= 1e-8) return null;
  const t = (z - az) / denominator;
  return t < 0 || t > 1 ? null : t;
}

/** Builds the same bounds, centroid, and segment count as a collected point list. */
function sampleFromAccumulator(
  z: number,
  accumulator: SliceAccumulator,
): SliceSample {
  if (accumulator.pointCount === 0) {
    return {
      z,
      bounds: null,
      centroid: null,
      areaEstimate: 0,
      contourSegments: 0,
    };
  }
  const bounds: Bounds3 = {
    min: [accumulator.minX, accumulator.minY, accumulator.minZ],
    max: [accumulator.maxX, accumulator.maxY, accumulator.maxZ],
  };
  const inversePointCount = 1 / accumulator.pointCount;
  return {
    z,
    bounds,
    centroid: [
      accumulator.sumX * inversePointCount,
      accumulator.sumY * inversePointCount,
      accumulator.sumZ * inversePointCount,
    ],
    areaEstimate:
      (bounds.max[0] - bounds.min[0]) * (bounds.max[1] - bounds.min[1]),
    contourSegments: Math.floor(accumulator.pointCount / 2),
  };
}

/**
 * Handles slice warnings in the analysis flow.
 */
export function sliceWarnings(
  mesh: MeshData,
  samples: SliceSample[],
): SliceWarning[] {
  const warnings: SliceWarning[] = [];
  for (let i = 1; i < samples.length; i++) {
    const prev = samples[i - 1];
    const current = samples[i];
    if (!prev || !current || prev.areaEstimate <= 1e-8) continue;
    const ratio =
      Math.abs(current.areaEstimate - prev.areaEstimate) / prev.areaEstimate;
    if (ratio > 0.45) {
      warnings.push({
        meshKey: meshKey(mesh),
        z: current.z,
        message: `Slice area changed by ${(ratio * 100).toFixed(1)}% from previous sample`,
      });
    }
  }
  return warnings;
}
