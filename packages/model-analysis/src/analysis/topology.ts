/**
 * @author Aidan Boissonneault
 * @file topology.ts
 * @purpose Provides topology behavior for the analysis in model analysis package.
 * @last-edited October 6, 2026
 */

import type { MeshData } from '@bushscad/ir';
import { weldMeshVertices } from './vertex-welding.js';

/**
 * Summary of topology, including boundary edges, non manifold edges, and disconnected
 * components.
 */
type TopologySummary = {
  boundaryEdges: number;
  nonManifoldEdges: number;
  disconnectedComponents: number;
  vertexWeldToleranceMm: number;
};

/**
 * Checks mesh connectivity and edge usage.
 * Loft and boolean failures often still produce triangles, but boundary,
 * non-manifold, or disconnected topology exposes the bad output directly.
 */
export function analyzeTopology(mesh: MeshData): TopologySummary {
  const edgeUse = new Map<string, { count: number; firstTriangle: number }>();
  const welded = weldMeshVertices(mesh.vertices);
  const triangleCount = Math.floor(mesh.indices.length / 3);
  const triangleParents = new Int32Array(triangleCount).fill(-1);
  for (let i = 0; i + 2 < mesh.indices.length; i += 3) {
    const triangleIndex = Math.floor(i / 3);
    const tri = [
      welded.vertexIds[mesh.indices[i] ?? 0] ?? 0,
      welded.vertexIds[mesh.indices[i + 1] ?? 0] ?? 0,
      welded.vertexIds[mesh.indices[i + 2] ?? 0] ?? 0,
    ];
    if (isDegenerateTriangle(mesh, i, tri)) continue;
    triangleParents[triangleIndex] = triangleIndex;
    addEdge(edgeUse, triangleParents, tri[0], tri[1], triangleIndex);
    addEdge(edgeUse, triangleParents, tri[1], tri[2], triangleIndex);
    addEdge(edgeUse, triangleParents, tri[2], tri[0], triangleIndex);
  }
  let boundaryEdges = 0;
  let nonManifoldEdges = 0;
  for (const usage of edgeUse.values()) {
    if (usage.count === 1) boundaryEdges++;
    if (usage.count > 2) nonManifoldEdges++;
  }
  return {
    boundaryEdges,
    nonManifoldEdges,
    disconnectedComponents: countComponents(triangleParents),
    vertexWeldToleranceMm: welded.tolerance,
  };
}

/** Excludes zero-area faces from topology while preserving them in render data. */
function isDegenerateTriangle(
  mesh: MeshData,
  indexOffset: number,
  weldedVertices: number[],
): boolean {
  const [a, b, c] = weldedVertices;
  return a === b || b === c || c === a
    ? true
    : hasZeroArea(mesh.vertices, mesh.indices, indexOffset);
}

/** Checks whether one mesh triangle collapses geometrically. */
function hasZeroArea(
  vertices: Float32Array,
  indices: Uint32Array,
  indexOffset: number,
): boolean {
  const ai = indices[indexOffset]! * 3;
  const bi = indices[indexOffset + 1]! * 3;
  const ci = indices[indexOffset + 2]! * 3;
  const abX = vertices[bi]! - vertices[ai]!;
  const abY = vertices[bi + 1]! - vertices[ai + 1]!;
  const abZ = vertices[bi + 2]! - vertices[ai + 2]!;
  const acX = vertices[ci]! - vertices[ai]!;
  const acY = vertices[ci + 1]! - vertices[ai + 1]!;
  const acZ = vertices[ci + 2]! - vertices[ai + 2]!;
  const crossX = abY * acZ - abZ * acY;
  const crossY = abZ * acX - abX * acZ;
  const crossZ = abX * acY - abY * acX;
  return crossX === 0 && crossY === 0 && crossZ === 0;
}

/**
 * Adds edge to its owning collection.
 */
function addEdge(
  edgeUse: Map<string, { count: number; firstTriangle: number }>,
  triangleParents: Int32Array,
  a: number,
  b: number,
  triangleIndex: number,
): void {
  if (a === b) return;
  const key = a < b ? `${a}:${b}` : `${b}:${a}`;
  const previous = edgeUse.get(key);
  if (previous) {
    previous.count += 1;
    joinTriangles(triangleParents, previous.firstTriangle, triangleIndex);
  } else {
    edgeUse.set(key, { count: 1, firstTriangle: triangleIndex });
  }
}

/** Joins triangles connected by a shared edge. */
function joinTriangles(parents: Int32Array, left: number, right: number): void {
  const leftRoot = triangleRoot(parents, left);
  const rightRoot = triangleRoot(parents, right);
  if (leftRoot !== rightRoot) parents[rightRoot] = leftRoot;
}

/** Finds a triangle's current disjoint-set representative. */
function triangleRoot(parents: Int32Array, triangle: number): number {
  let root = triangle;
  while (parents[root] !== root) root = parents[root] ?? root;
  while (parents[triangle] !== triangle) {
    const parent = parents[triangle] ?? triangle;
    parents[triangle] = root;
    triangle = parent;
  }
  return root;
}

/** Counts triangle components using shared-edge connectivity. */
function countComponents(parents: Int32Array): number {
  const roots = new Set<number>();
  for (let triangle = 0; triangle < parents.length; triangle++)
    if ((parents[triangle] ?? -1) >= 0)
      roots.add(triangleRoot(parents, triangle));
  return roots.size;
}
