import type { IROp, SourceSpan } from '../shared/ir.js';

export type CompilationGraphNodeKind =
  | 'source'
  | 'part'
  | 'recipe'
  | 'definition'
  | 'instance'
  | 'operation'
  | 'part-version'
  | 'relationship'
  | 'output';

export type CompilationGraphEdgeKind =
  | 'shape'
  | 'topology'
  | 'effect-order'
  | 'scope'
  | 'asset'
  | 'output'
  | 'barrier';

export type CompilationPolarity = 'positive' | 'negative' | 'neutral';
export type CompilationCostClass = 'metadata' | 'light' | 'medium' | 'heavy';

export type CompilationGraphNode = Readonly<{
  id: string;
  kind: CompilationGraphNodeKind;
  label: string;
  sourceOrder: number;
  span?: SourceSpan;
  partName?: string;
  operationKind?: IROp['kind'];
  polarity: CompilationPolarity;
  topologySensitive: boolean;
  orderSensitive: boolean;
  continuation: boolean;
  cacheSafe: boolean;
  estimatedCost: CompilationCostClass;
  recipeDigest?: string;
  /** Canonical recipe used to verify a compact digest before persistent reuse. */
  recipeCanonical?: string;
  semanticConsumerIds: readonly string[];
  dependencies: readonly string[];
  reads: readonly string[];
  writes: readonly string[];
  state: 'planned';
}>;

export type CompilationGraphEdge = Readonly<{
  id: string;
  from: string;
  to: string;
  kind: CompilationGraphEdgeKind;
  resource?: string;
}>;

export type CompilationPartDependency = Readonly<{
  partName: string;
  dependsOn: readonly string[];
}>;

export type CompilationGraph = Readonly<{
  version: 1;
  entrypoint: string;
  nodes: readonly CompilationGraphNode[];
  edges: readonly CompilationGraphEdge[];
  partDependencies: readonly CompilationPartDependency[];
  outputNodeId: string;
}>;

export type CompilationGraphDiagnosticCode =
  | 'duplicate-node'
  | 'duplicate-edge'
  | 'missing-node'
  | 'missing-producer'
  | 'multiple-producers'
  | 'resource-conflict'
  | 'cycle'
  | 'invalid-part-version'
  | 'nondeterministic-order';

export type CompilationGraphDiagnostic = Readonly<{
  code: CompilationGraphDiagnosticCode;
  message: string;
  nodeIds: readonly string[];
  resource?: string;
  span: SourceSpan;
}>;

/** Keep the graph available for diagnostics even when scheduling is unsafe. */
export type CompilationGraphBuildResult = Readonly<{
  graph: CompilationGraph;
  diagnostics: readonly CompilationGraphDiagnostic[];
  ok: boolean;
}>;
