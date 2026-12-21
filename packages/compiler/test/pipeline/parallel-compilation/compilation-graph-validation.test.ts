import type {
  CompilationGraph,
  CompilationGraphEdge,
  CompilationGraphNode,
} from '@bushscad/ir';
import { describe, expect, it } from 'vitest';
import { validateCompilationGraph } from '../../../src/index.js';

const span = { file: 'invalid-graph.bscd', line: 7, col: 11 };

/** Give every invalid example a source location so diagnostics can be traced to the node. */
function node(
  id: string,
  sourceOrder: number,
  fields: Partial<CompilationGraphNode> = {},
): CompilationGraphNode {
  return {
    id,
    kind: 'operation',
    label: id,
    sourceOrder,
    span,
    polarity: 'neutral',
    topologySensitive: false,
    orderSensitive: false,
    continuation: false,
    cacheSafe: false,
    estimatedCost: 'light',
    semanticConsumerIds: [],
    dependencies: [],
    reads: [],
    writes: [],
    state: 'planned',
    ...fields,
  };
}

function edge(from: string, to: string): CompilationGraphEdge {
  return { id: `${from}-${to}`, from, to, kind: 'shape' };
}

/** Construct invalid inputs directly without passing through the graph builder. */
function graph(
  nodes: readonly CompilationGraphNode[],
  edges: readonly CompilationGraphEdge[] = [],
  outputNodeId = nodes.at(-1)?.id ?? 'missing-output',
): CompilationGraph {
  return {
    version: 1,
    entrypoint: span.file,
    nodes,
    edges,
    partDependencies: [],
    outputNodeId,
  };
}

describe('parallel compilation graph validation', () => {
  it('reports missing and conflicting resource producers at the consumer span', () => {
    const diagnostics = validateCompilationGraph(
      graph([
        node('first', 0, { writes: ['shared'] }),
        node('second', 1, { writes: ['shared'] }),
        node('reader', 2, { reads: ['shared', 'absent'] }),
      ]),
    );

    expect(diagnostics.map(({ code }) => code)).toEqual([
      'missing-producer',
      'multiple-producers',
      'resource-conflict',
    ]);
    expect(diagnostics.every((diagnostic) => diagnostic.span === span)).toBe(
      true,
    );
  });

  it('counts parallel edges separately and reports only the blocked portion in ID order', () => {
    const edges = [
      edge('source', 'ready'),
      { ...edge('source', 'ready'), id: 'second', kind: 'scope' as const },
      edge('z', 'a'),
      edge('a', 'z'),
      edge('a', 'consumer'),
    ];
    const diagnostics = validateCompilationGraph(
      graph(
        ['z', 'source', 'ready', 'consumer', 'a'].map((id, i) => node(id, i)),
        edges,
      ),
    );
    expect(diagnostics).toMatchObject([
      { code: 'cycle', nodeIds: ['a', 'consumer', 'z'] },
    ]);
  });

  it('releases a wide set of independent consumers without changing the graph', () => {
    const consumers = Array.from({ length: 5000 }, (_, i) =>
      node('item' + i, i + 1),
    );
    const input = graph(
      [node('root', 0), ...consumers],
      consumers.map((n) => edge('root', n.id)),
    );
    expect(validateCompilationGraph(input)).toEqual([]);
    expect(input.nodes.slice(0, 3).map((n) => n.id)).toEqual([
      'root',
      'item0',
      'item1',
    ]);
  });

  it('preserves the first invalid position when a later node precedes an ordered prefix', () => {
    const input = graph([node('a', 1), node('b', 2), node('c', 0)]);
    expect(validateCompilationGraph(input)).toMatchObject([
      { code: 'nondeterministic-order', nodeIds: ['a'] },
    ]);
  });

  it('retains the diagnostic boundary of an empty ID in a malformed graph', () => {
    const input = graph(
      [node('z', 0), node('a', 1), node('', 2), node('leaf', 3)],
      [edge('a', ''), edge('z', 'leaf')],
    );
    expect(validateCompilationGraph(input)).toMatchObject([
      { code: 'cycle', nodeIds: ['leaf'] },
    ]);
  });
  it('reports cycles and invalid part-version chains', () => {
    const diagnostics = validateCompilationGraph(
      graph(
        [
          node('a', 0),
          node('b', 1),
          node('part-v2', 2, {
            kind: 'part-version',
            writes: ['part:case@2'],
          }),
        ],
        [edge('a', 'b'), edge('b', 'a')],
        'part-v2',
      ),
    );

    expect(diagnostics.map(({ code }) => code)).toEqual([
      'cycle',
      'invalid-part-version',
    ]);
  });

  it('reports missing edge endpoints and missing output nodes', () => {
    const diagnostics = validateCompilationGraph(
      graph(
        [node('only', 0)],
        [edge('missing-source', 'only')],
        'missing-output',
      ),
    );

    expect(diagnostics.map(({ code }) => code)).toEqual([
      'missing-node',
      'missing-node',
    ]);
  });
});
