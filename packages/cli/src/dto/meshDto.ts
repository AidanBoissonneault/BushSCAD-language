/**
 * @author Aidan Boissonneault
 * @file meshDto.ts
 * @purpose Provides mesh dto behavior for the dto in cli package.
 * @last-edited October 6, 2026
 */

import { meshPresentationMetadata, type MeshData } from '@bushscad/ir';
import type { MeshDto } from './types.js';

const PACKED_GEOMETRY_VALUE_THRESHOLD = 16_384;

/**
 * Converts internal mesh data into a serializable DTO. Small meshes retain the
 * array protocol for compatibility; large meshes use one base64 payload to
 * avoid allocating a JavaScript number per coordinate and index.
 */
export function meshToDto(mesh: MeshData): MeshDto {
  const metadata = {
    ...meshPresentationMetadata(mesh),
    ...(mesh.isHardwareVisual
      ? { isHardwareVisual: true as const, hardwareKind: mesh.hardwareKind }
      : {}),
  };
  if (
    mesh.vertices.length + mesh.normals.length + mesh.indices.length <
    PACKED_GEOMETRY_VALUE_THRESHOLD
  ) {
    return {
      ...metadata,
      vertices: Array.from(mesh.vertices),
      normals: Array.from(mesh.normals),
      indices: Array.from(mesh.indices),
    };
  }

  const vertexBytes = new Uint8Array(
    mesh.vertices.buffer,
    mesh.vertices.byteOffset,
    mesh.vertices.byteLength,
  );
  const normalBytes = new Uint8Array(
    mesh.normals.buffer,
    mesh.normals.byteOffset,
    mesh.normals.byteLength,
  );
  const indexBytes = new Uint8Array(
    mesh.indices.buffer,
    mesh.indices.byteOffset,
    mesh.indices.byteLength,
  );
  const packed = Buffer.allocUnsafe(
    vertexBytes.byteLength + normalBytes.byteLength + indexBytes.byteLength,
  );
  const packedBytes = new Uint8Array(packed.buffer, packed.byteOffset, packed.byteLength);
  packedBytes.set(vertexBytes, 0);
  packedBytes.set(normalBytes, vertexBytes.byteLength);
  packedBytes.set(indexBytes, vertexBytes.byteLength + normalBytes.byteLength);
  return {
    ...metadata,
    packedGeometry: {
      encoding: 'typed-array-native-v1',
      vertexValueCount: mesh.vertices.length,
      normalValueCount: mesh.normals.length,
      indexCount: mesh.indices.length,
      dataBase64: packed.toString('base64'),
    },
  };
}
