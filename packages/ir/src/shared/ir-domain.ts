import type { IRPlacement, SourceSpan } from './ir-core.js';

export type IRFit = {
  kind: 'fit';
  fitKind: string; // 'clearance' | 'slip' | 'press' | 'interference' | 'loose' | 'tight'
  fitName: string; // symbolic name e.g. 'M3_bolt'
  relation: 'through' | 'into';
  targetName: string; // target geometry name e.g. 'mounting_hole'
  toleranceLevel: string; // 'normal' | 'tight' | 'loose'
  resolvedOffsetMm: number; // concrete mm offset from active process profile
  processProfile: string; // e.g. 'std.printing.fdm', or 'none'
  span: SourceSpan;
};

// An expression fragment that the OCCT bridge can evaluate against real shapes.
// Deliberately simpler than the full Expr AST — only what validation queries need.
export type IRAssertExpr =
  | { kind: 'literal'; value: number }
  | { kind: 'query'; fn: string; args: string[] } // fn = 'face_area' | 'volume' | etc., args = resolved IR names
  | {
      kind: 'binary';
      op: '+' | '-' | '*' | '/';
      left: IRAssertExpr;
      right: IRAssertExpr;
    };

export type IRAssert = {
  kind: 'assert';
  left: IRAssertExpr;
  op: '>=' | '<=' | '>' | '<' | '==' | '!=';
  right: IRAssertExpr;
  severity: 'error' | 'warning';
  message: string | null;
  span: SourceSpan;
};

export type ValidationResult = {
  passed: boolean;
  severity: 'error' | 'warning';
  message: string;
  span: SourceSpan;
};

export type IRHardwareVisual = {
  kind: 'hardware_visual';
  hardwareKind: 'bolt' | 'insert';
  objName: string;
  diameterMm: number;
  heightMm: number;
  headDiameterMm?: number; // bolt hex-head across-flats (bolt only)
  headHeightMm?: number; // bolt head height (bolt only)
  placement: IRPlacement;
  span: SourceSpan;
};

export type IRImportShape = {
  kind: 'importShape';
  name: string;
  fsPath: string;
  format: 'step' | 'stl';
  span: SourceSpan;
};

export type IRHeal = {
  kind: 'heal';
  target: string;
  tolerance: number;
  span: SourceSpan;
};

export type IRDefeature = {
  kind: 'defeature';
  target: string;
  featureType: 'holes' | 'pockets';
  threshold: number;
  span: SourceSpan;
};

export type IRRef = {
  kind: 'ref';
  name: string;
  baseName: string;
  span: SourceSpan;
};

export type IRDeclareShape = {
  kind: 'declareShape';
  name: string;
  span: SourceSpan;
};

export type IRAlignShape = {
  kind: 'alignShape';
  name: string;
  instanceName: string;
  sourceRef: string | null;
  targetPlacement: IRPlacement;
  span: SourceSpan;
};

export type IRJoint = {
  kind: 'joint';
  name: string;
  jointType: 'fixed' | 'revolute' | 'slider' | 'planar' | 'ball';
  sideA: string; // symbolic face label e.g. "lid.hinge_axis"
  sideB: string; // e.g. "housing.hinge_axis"
  limitMin?: number; // deg for revolute/ball, mm for slider/planar
  limitMax?: number;
  defaultValue?: number;
  span: SourceSpan;
};

export type ResolvedJointData = {
  name: string;
  jointType: IRJoint['jointType'];
  limitMin?: number;
  limitMax?: number;
  defaultValue: number;
  origin: [number, number, number]; // pivot point in world coords
  axis: [number, number, number]; // unit direction for rotation/translation
  movingPartName: string; // sideA object prefix
  staticPartName: string; // sideB object prefix
};
