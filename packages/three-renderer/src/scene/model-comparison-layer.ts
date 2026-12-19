import { createComparisonMaterial } from '../materials/comparison-material.js';
import * as THREE from 'three';
import type { MeshData } from '@bushscad/ir';

export type ComparisonCategory = 'common' | 'added' | 'removed';
export type ComparisonMeshes = Record<ComparisonCategory, readonly MeshData[]>;
export type ComparisonDisplay = {
  opacity: number;
  common: boolean;
  added: boolean;
  removed: boolean;
  section: boolean;
};

/** Owns three registered geometry layers independently of live-model layouts. */
export class ModelComparisonLayer {
  readonly group = new THREE.Group();
  readonly bounds = new THREE.Box3();
  private readonly meshes: Array<{
    category: ComparisonCategory;
    mesh: THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>;
  }> = [];

  /** Replaces comparison buffers and releases every previous GPU resource. */
  setMeshes(layers: ComparisonMeshes): void {
    this.dispose();
    for (const category of ['common', 'added', 'removed'] as const) {
      for (const data of layers[category]) {
        const geometry = new THREE.BufferGeometry();
        geometry.setAttribute(
          'position',
          new THREE.BufferAttribute(data.vertices, 3),
        );
        geometry.setAttribute(
          'normal',
          new THREE.BufferAttribute(data.normals, 3),
        );
        geometry.setIndex(new THREE.BufferAttribute(data.indices, 1));
        const material = createComparisonMaterial(category);
        const mesh = new THREE.Mesh(geometry, material);
        mesh.renderOrder = { common: 0, removed: 1, added: 2 }[category];
        mesh.userData.comparisonCategory = category;
        this.group.add(mesh);
        this.meshes.push({ category, mesh });
        geometry.computeBoundingBox();
        if (geometry.boundingBox) this.bounds.union(geometry.boundingBox);
      }
    }
  }

  /** Applies category controls and a shared center section without moving geometry or camera. */
  setDisplay(display: ComparisonDisplay): void {
    const opacity = Math.max(0.05, Math.min(0.9, display.opacity));
    const center = this.bounds.getCenter(new THREE.Vector3());
    for (const { category, mesh } of this.meshes) {
      mesh.visible = display[category];
      mesh.material.opacity = category === 'common' ? 1 : opacity;
      mesh.material.clippingPlanes = display.section
        ? [new THREE.Plane(new THREE.Vector3(0, 0, -1), center.z)]
        : null;
      mesh.material.needsUpdate = true;
    }
  }

  /** Releases owned buffers while keeping the scene node reusable. */
  dispose(): void {
    for (const { mesh } of this.meshes) {
      mesh.geometry.dispose();
      mesh.material.dispose();
    }
    this.meshes.length = 0;
    this.group.clear();
    this.bounds.makeEmpty();
  }
}
