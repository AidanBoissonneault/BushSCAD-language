import { describe, expect, it, vi } from 'vitest';
import * as THREE from 'three';
import type { MeshData } from '@bushscad/ir';
import { ModelComparisonLayer } from '../../src/scene/model-comparison-layer.js';

const mesh: MeshData = {
  partName: 'part',
  color: '#fff',
  vertices: new Float32Array([40, 0, 0, 50, 0, 0, 40, 10, 0]),
  normals: new Float32Array([0, 0, 1, 0, 0, 1, 0, 0, 1]),
  indices: new Uint32Array([0, 1, 2]),
};

describe('registered volume difference layers', () => {
  it('keeps world coordinates and opaque/transparent depth policy per category', () => {
    const layer = new ModelComparisonLayer();
    layer.setMeshes({ common: [mesh], added: [mesh], removed: [mesh] });
    const [common, added, removed] = layer.group.children as THREE.Mesh<
      THREE.BufferGeometry,
      THREE.MeshStandardMaterial
    >[];
    expect(common.position.toArray()).toEqual([0, 0, 0]);
    expect(layer.bounds.min.x).toBe(40);
    expect(common.material.opacity).toBe(1);
    expect(common.material.depthWrite).toBe(true);
    expect(added.material.opacity).toBe(0.35);
    expect(added.material.transparent).toBe(true);
    expect(added.material.depthWrite).toBe(false);
    expect(added.material.depthTest).toBe(true);
    expect(added.material.color.getHexString()).toBe('25c96b');
    expect(removed.material.color.getHexString()).toBe('ec4d56');
    layer.setDisplay({
      common: false,
      added: true,
      removed: true,
      section: true,
      opacity: 0.6,
    });
    expect(common.visible).toBe(false);
    expect(common.material.opacity).toBe(1);
    expect(added.material.opacity).toBe(0.6);
    expect(added.material.clippingPlanes).toHaveLength(1);
    expect(layer.bounds.min.x).toBe(40);
    layer.dispose();
  });
  it('disposes native GPU buffers on replacement and final teardown', () => {
    const layer = new ModelComparisonLayer();
    layer.setMeshes({ common: [mesh], added: [], removed: [] });
    const object = layer.group.children[0] as THREE.Mesh<
      THREE.BufferGeometry,
      THREE.MeshStandardMaterial
    >;
    const geometry = vi.spyOn(object.geometry, 'dispose');
    const material = vi.spyOn(object.material, 'dispose');
    layer.setMeshes({ common: [], added: [], removed: [] });
    expect(geometry).toHaveBeenCalledOnce();
    expect(material).toHaveBeenCalledOnce();
    expect(layer.group.children).toHaveLength(0);
    expect(layer.bounds.isEmpty()).toBe(true);
    layer.dispose();
    expect(geometry).toHaveBeenCalledOnce();
  });
});
