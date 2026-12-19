import type { MeshData } from './ir.js';

export type MeshPresentationMetadata = Pick<
  MeshData,
  'partName' | 'bodyName' | 'color' | 'usesDefaultColor' | 'material'
>;

/** Transport must distinguish authored colors from theme defaults while omitting absent fields. */
export function meshPresentationMetadata(
  mesh: MeshPresentationMetadata,
): MeshPresentationMetadata {
  const { partName, bodyName, color, usesDefaultColor, material } = mesh;
  const metadata: MeshPresentationMetadata = bodyName
    ? { partName, bodyName, color }
    : { partName, color };
  if (usesDefaultColor) metadata.usesDefaultColor = true;
  if (material) metadata.material = material;
  return metadata;
}
