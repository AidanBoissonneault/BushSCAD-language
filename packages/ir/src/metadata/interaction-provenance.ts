import type { IRPlacement, SourceSpan } from '../shared/ir-core.js';
import type { ResolvedSelectorKind } from '../references/resolved-selection.js';
import type {
  InteractionSketchDefinition,
  InteractionSketchInstance,
} from './sketch-instances.js';

export type InteractionEntityKind =
  | 'part'
  | 'object'
  | 'generated-instance'
  | 'sketch'
  | 'surface'
  | 'imported'
  | 'face'
  | 'edge'
  | 'corner'
  | 'point';

export type InteractionEntity = {
  readonly id: string;
  readonly kind: InteractionEntityKind;
  readonly name: string;
  readonly ownerId?: string;
  readonly declarationSpan: SourceSpan;
  readonly linkSpan?: SourceSpan;
  readonly effectIds: readonly string[];
  readonly instancePath?: string;
  readonly selectorKind?: Exclude<ResolvedSelectorKind, 'expanded-selection'>;
  readonly selectionId?: string;
  readonly collectionValueCount?: number;
  readonly collectionValues?: readonly string[];
  readonly placement?: IRPlacement;
  readonly rendered: boolean;
};

export type InteractionEffect = {
  readonly id: string;
  readonly kind: string;
  readonly span: SourceSpan;
  readonly inputEntityIds: readonly string[];
  readonly outputEntityIds: readonly string[];
};

export type InteractionInvocation = {
  readonly id: string;
  readonly name: string;
  readonly span: SourceSpan;
  readonly linkSpan: SourceSpan;
  readonly entityIds: readonly string[];
};

export type InteractionReferenceSegment = {
  readonly span: SourceSpan;
  readonly targetIds: readonly string[];
};

export type InteractionReference = {
  readonly id: string;
  readonly span: SourceSpan;
  readonly groupSpan: SourceSpan;
  readonly segments: readonly InteractionReferenceSegment[];
  readonly targetIds: readonly string[];
};

export type InteractionFaceRange = {
  readonly id: string;
  readonly ownerEntityId: string;
  readonly semanticTargetIds: readonly string[];
  readonly triangleStart: number;
  readonly triangleCount: number;
};

export type InteractionPolyline = {
  readonly id: string;
  readonly ownerEntityId: string;
  readonly semanticTargetIds: readonly string[];
  readonly points: readonly number[];
};

export type InteractionPoint = {
  readonly id: string;
  readonly ownerEntityId: string;
  readonly semanticTargetIds: readonly string[];
  readonly point: readonly [number, number, number];
  readonly role?: 'reference-point';
};

export type InteractionMeshTopology = {
  readonly meshIndex: number;
  readonly partEntityId: string;
  readonly objectEntityId?: string;
  readonly faces: readonly InteractionFaceRange[];
  readonly edges: readonly InteractionPolyline[];
  readonly corners: readonly InteractionPoint[];
};

/**
 * Immutable compiler-to-viewport relationship table for one successful build.
 * Source and geometry interactions need stable plain-data identity without
 * leaking parser, VS Code, Three.js, or OpenCascade runtime objects across APIs.
 */
export type InteractionSnapshot = {
  readonly version: 1;
  readonly entrypoint: string;
  readonly entities: readonly InteractionEntity[];
  readonly effects: readonly InteractionEffect[];
  readonly invocations?: readonly InteractionInvocation[];
  readonly references: readonly InteractionReference[];
  readonly topology: readonly InteractionMeshTopology[];
  readonly sketchDefinitions?: readonly InteractionSketchDefinition[];
  readonly sketchInstances?: readonly InteractionSketchInstance[];
};
