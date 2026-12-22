import { describe, expect, it } from 'vitest';
import {
  GraphAssembly,
  type NodeDraft,
} from '../../../src/pipeline/parallel-compilation/graph-assembly.js';

/** Drafts can already carry names when later edges register the same resources. */
function node(key: string, sourceOrder: number): NodeDraft {
  return {
    kind: 'operation',
    key,
    label: key,
    sourceOrder,
    polarity: 'neutral',
    topologySensitive: false,
    orderSensitive: false,
    continuation: false,
    cacheSafe: false,
    estimatedCost: 'light',
  };
}

describe('compilation graph assembly', () => {
  it('sorts unique names and consumers only in the frozen snapshot', () => {
    const assembly = new GraphAssembly();
    const a = assembly.addNode({
      ...node('left', 0),
      writes: ['shared', 'shared'],
    });
    const b = assembly.addNode({
      ...node('right', 1),
      reads: ['shared'],
      semanticConsumerIds: ['two'],
    });
    assembly.addConsumer(b, 'two');
    assembly.addConsumer(b, 'one');
    assembly.addEdge(a, b, 'scope', 'shared');
    assembly.addEdge(a, b, 'shape', 'shared');
    assembly.addEdge(a, b, 'shape', 'shared');
    assembly.addEdge(a, b, 'shape', 'extra');
    const before = assembly.freeze('test', [], b);
    const [left, right] = before.nodes;
    expect(left.writes).toEqual(['extra', 'shared']);
    expect(right.reads).toEqual(['extra', 'shared']);
    expect(right.dependencies).toEqual([a]);
    expect(right.semanticConsumerIds).toEqual(['one', 'two']);
    expect(before.edges.map((edge) => [edge.kind, edge.resource])).toEqual([
      ['scope', 'shared'],
      ['shape', 'extra'],
      ['shape', 'shared'],
    ]);
    expect(before.edges.every(Object.isFrozen)).toBe(true);
    expect(Object.isFrozen(right.dependencies)).toBe(true);
    assembly.addConsumer(b, 'three');
    assembly.addEdge(a, b, 'shape', 'new');
    expect(right.semanticConsumerIds).toEqual(['one', 'two']);
    expect(right.reads).toEqual(['extra', 'shared']);
    expect(assembly.freeze('test', [], b).nodes[1].reads).toEqual([
      'extra',
      'new',
      'shared',
    ]);
  });
});
