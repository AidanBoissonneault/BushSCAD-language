import { describe, expect, it } from 'vitest';
import { meshToDto } from '../../src/dto/meshDto.js';
import type { MeshData } from '@bushscad/ir';

describe('mesh DTO serialization', () => {
  it('retains array geometry for small compatibility payloads', () => {
    const result = meshToDto(mesh(1));

    expect(result.vertices).toHaveLength(9);
    expect(result.normals).toHaveLength(9);
    expect(result.indices).toHaveLength(3);
    expect(result.packedGeometry).toBeUndefined();
  });

  it('packs high-detail meshes without expanding typed values into JSON numbers', () => {
    const source = mesh(100_000);
    const result = meshToDto(source);
    const json = JSON.stringify(result);
    const expandedJson = JSON.stringify({
      vertices: Array.from(source.vertices),
      normals: Array.from(source.normals),
      indices: Array.from(source.indices),
    });
    const restored = JSON.parse(json) as typeof result;
    const packed = restored.packedGeometry;

    expect(packed).toBeDefined();
    if (!packed) throw new Error('Expected packed mesh geometry.');
    expect(Buffer.byteLength(json)).toBeLessThan(
      Buffer.byteLength(expandedJson) * 0.6,
    );
    const bytes = Buffer.from(packed.dataBase64, 'base64');
    const aligned = bytes.buffer.slice(
      bytes.byteOffset,
      bytes.byteOffset + bytes.byteLength,
    );
    expect(
      Array.from(new Float32Array(aligned, 0, packed.vertexValueCount).slice(0, 6)),
    ).toEqual(Array.from(source.vertices.slice(0, 6)));
    expect(
      Array.from(
        new Uint32Array(
          aligned,
          (packed.vertexValueCount + packed.normalValueCount) * 4,
          packed.indexCount,
        ).slice(0, 6),
      ),
    ).toEqual(Array.from(source.indices.slice(0, 6)));
  });
});

/** Creates a deterministic mesh for DTO sizing and round-trip checks. */
function mesh(triangleCount: number): MeshData {
  const vertexCount = triangleCount * 3;
  const vertices = new Float32Array(vertexCount * 3);
  const normals = new Float32Array(vertexCount * 3);
  const indices = new Uint32Array(vertexCount);
  for (let index = 0; index < vertexCount; index += 1) {
    const point = index * 3;
    vertices[point] = (index % 1000) * 0.1234567;
    vertices[point + 1] = Math.floor(index / 1000) * 0.2345678;
    vertices[point + 2] = (index % 7) * 0.3456789;
    normals[point] = 0.57735026;
    normals[point + 1] = 0.4082483;
    normals[point + 2] = 0.70710677;
    indices[index] = index;
  }
  return { partName: 'high-detail', color: '#336699', vertices, normals, indices };
}
