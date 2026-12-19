import type { IROp, SourceSpan } from '../shared/ir.js';

export type PreparedComponentOperationKind = Extract<
  IROp['kind'],
  'solidPrimitive' | 'extrude' | 'revolve' | 'radial_extrude' | 'loft' | 'sweep'
>;

/** A worker must retain source and consumer identity when transferring lossless geometry. */
export type PreparedComponentArtifact = Readonly<{
  format: 'occt-brep-v1';
  partName: string;
  name: string;
  operationKind: PreparedComponentOperationKind;
  span: SourceSpan;
  semanticConsumerIds: readonly string[];
  brep: Uint8Array;
}>;
