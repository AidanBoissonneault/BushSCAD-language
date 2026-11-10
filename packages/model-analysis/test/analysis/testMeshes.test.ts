/**
 * @author Aidan Boissonneault
 * @file testMeshes.test.ts
 * @purpose Tests test meshes behavior in the analysis in model analysis package.
 * @last-edited October 6, 2026
 */

import { describe, expect, it } from 'vitest';
import type { MeshData } from '@bushscad/ir';
import { computeMeshMetrics } from '../../src/analysis/meshMetrics.js';
import { analyzeTopology } from '../../src/analysis/topology.js';
import { compareMeshes } from '../../src/comparison/compare.js';
import { analyzeMeshes } from '../../src/analysis/analyzeMesh.js';
import { analyzeSlices } from '../../src/analysis/slices.js';

describe('model mesh analysis', () => {
  it('computes bounds, area, and volume for a tetrahedron', () => {
    const metrics = computeMeshMetrics(tetrahedron());
    expect(metrics.bounds).toEqual({ min: [0, 0, 0], max: [1, 1, 1] });
    expect(metrics.surfaceArea).toBeGreaterThan(2);
    expect(Math.abs(metrics.signedVolume)).toBeCloseTo(1 / 6, 5);
    expect(metrics.degenerateTriangles).toBe(0);
  });

  it('counts triangles with exactly zero mesh area as degenerate', () => {
    const metrics = computeMeshMetrics(
      mesh([0, 0, 0, 1, 1, 0, 2, 2, 0], [0, 1, 2]),
    );
    expect(metrics.degenerateTriangles).toBe(1);
  });

  it('keeps zero-area triangles out of topology without renumbering mesh indices', () => {
    const meshWithDegenerateNeighbor = mesh(
      [0, 0, 0, 1, 0, 0, 0, 1, 0, 2, 0, 0],
      [0, 1, 2, 0, 1, 3],
    );

    expect(meshWithDegenerateNeighbor.indices).toHaveLength(6);
    expect(
      computeMeshMetrics(meshWithDegenerateNeighbor).degenerateTriangles,
    ).toBe(1);
    expect(analyzeTopology(meshWithDegenerateNeighbor)).toMatchObject({
      boundaryEdges: 3,
      nonManifoldEdges: 0,
      disconnectedComponents: 1,
    });
  });

  it('keeps very small but nonzero triangles in the mesh metrics', () => {
    const metrics = computeMeshMetrics(
      mesh([0, 0, 0, 1, 0, 0, 1, 1e-14, 0], [0, 1, 2]),
    );
    expect(metrics.degenerateTriangles).toBe(0);
  });

  it('detects boundary edges on an open square mesh', () => {
    const topology = analyzeTopology(openSquare());
    expect(topology.boundaryEdges).toBe(4);
    expect(topology.nonManifoldEdges).toBe(0);
    expect(topology.disconnectedComponents).toBe(1);
  });

  it('joins face-local vertices within Float32 precision for a closed mesh', () => {
    const topology = analyzeTopology(faceLocalTetrahedron(4e-8));
    expect(topology.boundaryEdges).toBe(0);
    expect(topology.nonManifoldEdges).toBe(0);
    expect(topology.disconnectedComponents).toBe(1);
    expect(topology.vertexWeldToleranceMm).toBeGreaterThan(1e-8);
  });

  it('detects disconnected components', () => {
    const topology = analyzeTopology(twoSquares());
    expect(topology.disconnectedComponents).toBe(2);
  });

  it('does not join components separated beyond the mesh precision tolerance', () => {
    const topology = analyzeTopology(twoSquaresSeparatedBy(0.00001));
    expect(topology.disconnectedComponents).toBe(2);
  });

  it('keeps nearby low-axis geometry separate when placed far from the origin', () => {
    const topology = analyzeTopology(twoSquaresNearAtLargeX(1e-5));
    expect(topology.boundaryEdges).toBe(8);
    expect(topology.nonManifoldEdges).toBe(0);
    expect(topology.disconnectedComponents).toBe(2);
  });

  it('keeps solids that touch at one vertex in separate components', () => {
    const topology = analyzeTopology(twoSquaresTouchingAtOneVertex());
    expect(topology.disconnectedComponents).toBe(2);
  });

  it('builds mesh analysis records and comparison deltas', () => {
    const first = analyzeMeshes([openSquare()]).analyses;
    const second = analyzeMeshes([scaledSquare()]).analyses;
    const comparison = compareMeshes(first, second);
    expect(comparison).toHaveLength(1);
    expect(comparison[0]?.surfaceAreaDelta).toBeGreaterThan(0);
    expect(comparison[0]?.dimensionDeltas[0]).toBe(1);
  });

  it('samples highly detailed meshes without spreading their vertices onto the call stack', () => {
    const samples = analyzeSlices(repeatedTriangleMesh(50_000));

    expect(samples).toHaveLength(9);
    expect(samples[0]?.contourSegments).toBe(50_000);
    expect(samples[0]?.areaEstimate).toBeGreaterThan(0);
  });
});

/**
 * Builds the mesh data required by the current operation.
 */
function mesh(
  vertices: number[],
  indices: number[],
  bodyName = 'body',
): MeshData {
  return {
    partName: 'part',
    bodyName,
    color: '#94a3b8',
    vertices: new Float32Array(vertices),
    normals: new Float32Array(
      vertices.map((_, index) => (index % 3 === 2 ? 1 : 0)),
    ),
    indices: new Uint32Array(indices),
  };
}

/**
 * Handles tetrahedron in the analysis flow.
 */
function tetrahedron(): MeshData {
  return mesh(
    [0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 1],
    [0, 2, 1, 0, 1, 3, 1, 2, 3, 2, 0, 3],
  );
}

/**
 * Opens square and initializes its resources.
 */
function openSquare(): MeshData {
  return mesh([0, 0, 0, 1, 0, 0, 1, 1, 0, 0, 1, 0], [0, 1, 2, 0, 2, 3]);
}

/**
 * Handles scaled square in the analysis flow.
 */
function scaledSquare(): MeshData {
  return mesh([0, 0, 0, 2, 0, 0, 2, 2, 0, 0, 2, 0], [0, 1, 2, 0, 2, 3]);
}

/**
 * Handles two squares in the analysis flow.
 */
function twoSquares(): MeshData {
  return mesh(
    [0, 0, 0, 1, 0, 0, 1, 1, 0, 0, 1, 0, 3, 0, 0, 4, 0, 0, 4, 1, 0, 3, 1, 0],
    [0, 1, 2, 0, 2, 3, 4, 5, 6, 4, 6, 7],
  );
}

/** Builds a tetrahedron with duplicated, slightly perturbed face vertices. */
function faceLocalTetrahedron(perturbation: number): MeshData {
  const points = [
    [0, 0, 0],
    [1, 0, 0],
    [0, 1, 0],
    [0, 0, 1],
  ];
  const faces = [
    [0, 2, 1],
    [0, 1, 3],
    [1, 2, 3],
    [2, 0, 3],
  ];
  const vertices = faces.flatMap((face, faceIndex) =>
    face.flatMap((pointIndex, corner) => {
      const point = points[pointIndex] ?? [0, 0, 0];
      const shouldPerturbSharedPoint = faceIndex === 1 && corner === 2;
      return shouldPerturbSharedPoint
        ? [point[0] + perturbation, point[1], point[2]]
        : point;
    }),
  );
  return mesh(
    vertices,
    Array.from({ length: 12 }, (_, index) => index),
  );
}

/** Builds separate square components with a controlled spatial gap. */
function twoSquaresSeparatedBy(gap: number): MeshData {
  return mesh(
    [
      0,
      0,
      0,
      1,
      0,
      0,
      1,
      1,
      0,
      0,
      1,
      0,
      1 + gap,
      0,
      0,
      2 + gap,
      0,
      0,
      2 + gap,
      1,
      0,
      1 + gap,
      1,
      0,
    ],
    [0, 1, 2, 0, 2, 3, 4, 5, 6, 4, 6, 7],
  );
}

/** Builds close surfaces on small Y coordinates at a distant X placement. */
function twoSquaresNearAtLargeX(gap: number): MeshData {
  return mesh(
    [
      200,
      0,
      0,
      201,
      0,
      0,
      201,
      1,
      0,
      200,
      1,
      0,
      200,
      1 + gap,
      0,
      201,
      1 + gap,
      0,
      201,
      2 + gap,
      0,
      200,
      2 + gap,
      0,
    ],
    [0, 1, 2, 0, 2, 3, 4, 5, 6, 4, 6, 7],
  );
}

/** Builds two closed-outline surfaces that share one coordinate but no edge. */
function twoSquaresTouchingAtOneVertex(): MeshData {
  return mesh(
    [
      0, 0, 0, 1, 0, 0, 1, 1, 0, 0, 1, 0, 0, 0, 0, -1, 0, 0, -1, -1, 0, 0, -1,
      0,
    ],
    [0, 1, 2, 0, 2, 3, 4, 5, 6, 4, 6, 7],
  );
}

/** Builds repeated triangles with an index buffer larger than spread-call limits. */
function repeatedTriangleMesh(triangleCount: number): MeshData {
  const indices = new Uint32Array(triangleCount * 3);
  for (let offset = 0; offset < indices.length; offset += 3) {
    indices[offset] = 0;
    indices[offset + 1] = 1;
    indices[offset + 2] = 2;
  }
  return {
    partName: 'detailed',
    bodyName: 'repeated-faces',
    color: '#94a3b8',
    vertices: new Float32Array([0, 0, 0, 1, 0, 1, 0, 1, 1]),
    normals: new Float32Array([0, 0, 1, 0, 0, 1, 0, 0, 1]),
    indices,
  };
}
