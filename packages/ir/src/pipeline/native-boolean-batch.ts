export type NativeBooleanBatchKind = 'cut' | 'additive-extrude' | 'fuse';

export type NativeBooleanBatch = Readonly<{
  id: string;
  partName: string;
  kind: NativeBooleanBatchKind;
  targetName: string;
  memberOpIndices: readonly number[];
  memberNames: readonly string[];
}>;

export type NativeBooleanBatchRejection = Readonly<{
  partName: string;
  opIndex: number;
  opKind: 'cut' | 'extrude' | 'fuse';
  opName: string;
  reason: string;
}>;

/** The owner worker needs both accepted groups and reasons for keeping other operations separate. */
export type NativeBooleanBatchPlan = Readonly<{
  version: 1;
  batches: readonly NativeBooleanBatch[];
  rejections: readonly NativeBooleanBatchRejection[];
}>;
