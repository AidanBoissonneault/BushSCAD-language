/**
 * Maps face-local mesh vertices to shared topology vertices for analysis.
 * Each axis uses half its own largest-coordinate ULP, so a distant X
 * placement cannot widen the tolerance used for small Y or Z features.
 */

const FLOAT32_EPSILON = 1.1920928955078125e-7;

type VertexWeldContext = {
  vertices: Float32Array;
  vertexIds: Uint32Array;
  tolerance: [number, number, number];
  exact: Map<string, number>;
  buckets: Map<string, number[]>;
  representativeVertices: number[];
};

/**
 * Welds coincident face-local vertices using precision available in the mesh.
 * OCCT extraction repeats vertices across face normals; analysis needs shared
 * edge identity to detect closed and non-manifold surfaces.
 */
export function weldMeshVertices(vertices: Float32Array): {
  vertexIds: Uint32Array;
  tolerance: number;
} {
  const vertexCount = Math.floor(vertices.length / 3);
  const context = createVertexWeldContext(vertices, vertexCount);
  for (let vertex = 0; vertex < vertexCount; vertex++) {
    const offset = vertex * 3;
    context.vertexIds[vertex] = resolveVertex(
      context,
      vertex,
      vertices[offset] ?? 0,
      vertices[offset + 1] ?? 0,
      vertices[offset + 2] ?? 0,
    );
  }
  return {
    vertexIds: context.vertexIds,
    tolerance: Math.max(...context.tolerance),
  };
}

/** Initializes maps and computes the half-ULP weld radius for this mesh. */
function createVertexWeldContext(
  vertices: Float32Array,
  vertexCount: number,
): VertexWeldContext {
  const maxAbsByAxis: [number, number, number] = [0, 0, 0];
  for (let offset = 0; offset + 2 < vertices.length; offset += 3) {
    for (let axis = 0; axis < 3; axis++) {
      const value = vertices[offset + axis] ?? 0;
      if (Number.isFinite(value))
        maxAbsByAxis[axis] = Math.max(maxAbsByAxis[axis], Math.abs(value));
    }
  }
  const tolerance = maxAbsByAxis.map(
    (maxAbsCoordinate) => (maxAbsCoordinate * FLOAT32_EPSILON) / 2,
  ) as [number, number, number];
  return {
    vertices,
    vertexIds: new Uint32Array(vertexCount),
    tolerance,
    exact: new Map(),
    buckets: new Map(),
    representativeVertices: [],
  };
}

/** Finds or records the representative for one mesh vertex. */
function resolveVertex(
  context: VertexWeldContext,
  vertex: number,
  x: number,
  y: number,
  z: number,
): number {
  if (!hasFiniteCoordinates(x, y, z))
    return addRepresentative(context, vertex, x, y, z);

  const exactKey = `${x},${y},${z}`;
  const known = context.exact.get(exactKey);
  if (known !== undefined) return known;

  const matching = matchingNeighbor(context, x, y, z);
  const representative =
    matching ?? addRepresentative(context, vertex, x, y, z);
  context.exact.set(exactKey, representative);
  return representative;
}

/** Searches the surrounding spatial cells for a vertex within weld tolerance. */
function matchingNeighbor(
  context: VertexWeldContext,
  x: number,
  y: number,
  z: number,
): number | undefined {
  const cellX = coordinateCell(x, context.tolerance[0]);
  const cellY = coordinateCell(y, context.tolerance[1]);
  const cellZ = coordinateCell(z, context.tolerance[2]);
  for (let dx = -1; dx <= 1; dx++) {
    for (let dy = -1; dy <= 1; dy++) {
      for (let dz = -1; dz <= 1; dz++) {
        const match = matchingCell(
          context,
          cellX + dx,
          cellY + dy,
          cellZ + dz,
          x,
          y,
          z,
        );
        if (match !== undefined) return match;
      }
    }
  }
}

/** Checks representative vertices indexed in one neighboring cell. */
function matchingCell(
  context: VertexWeldContext,
  cellX: number,
  cellY: number,
  cellZ: number,
  x: number,
  y: number,
  z: number,
): number | undefined {
  const candidates = context.buckets.get(cellKey(cellX, cellY, cellZ));
  for (const candidate of candidates ?? []) {
    if (withinTolerance(context, candidate, x, y, z)) return candidate;
  }
}

/** Tests squared coordinate distance without allocating temporary vectors. */
function withinTolerance(
  context: VertexWeldContext,
  candidate: number,
  x: number,
  y: number,
  z: number,
): boolean {
  const offset = (context.representativeVertices[candidate] ?? 0) * 3;
  const deltaX = x - (context.vertices[offset] ?? 0);
  const deltaY = y - (context.vertices[offset + 1] ?? 0);
  const deltaZ = z - (context.vertices[offset + 2] ?? 0);
  const normalizedX = normalizedAxisDistance(deltaX, context.tolerance[0]);
  const normalizedY = normalizedAxisDistance(deltaY, context.tolerance[1]);
  const normalizedZ = normalizedAxisDistance(deltaZ, context.tolerance[2]);
  return normalizedX ** 2 + normalizedY ** 2 + normalizedZ ** 2 <= 1;
}

/** Converts one coordinate to the spatial bucket for its axis tolerance. */
function coordinateCell(value: number, tolerance: number): number {
  return tolerance > 0 ? Math.floor(value / tolerance) : 0;
}

/** Returns normalized axis distance, rejecting unequal values on a fixed axis. */
function normalizedAxisDistance(delta: number, tolerance: number): number {
  if (tolerance > 0) return delta / tolerance;
  return delta === 0 ? 0 : Number.POSITIVE_INFINITY;
}

/** Adds a vertex representative and indexes its spatial cell when applicable. */
function addRepresentative(
  context: VertexWeldContext,
  vertex: number,
  x: number,
  y: number,
  z: number,
): number {
  const id = context.representativeVertices.length;
  context.representativeVertices.push(vertex);
  if (hasFiniteCoordinates(x, y, z)) {
    const key = cellKey(
      coordinateCell(x, context.tolerance[0]),
      coordinateCell(y, context.tolerance[1]),
      coordinateCell(z, context.tolerance[2]),
    );
    const bucket = context.buckets.get(key) ?? [];
    bucket.push(id);
    context.buckets.set(key, bucket);
  }
  return id;
}

/** Determines whether a coordinate tuple can participate in spatial welding. */
function hasFiniteCoordinates(x: number, y: number, z: number): boolean {
  return Number.isFinite(x) && Number.isFinite(y) && Number.isFinite(z);
}

/** Serializes a spatial cell coordinate tuple. */
function cellKey(x: number, y: number, z: number): string {
  return `${x}:${y}:${z}`;
}
