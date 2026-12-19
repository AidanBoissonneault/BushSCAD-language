import type {
  IRFaceLabel,
  IRParamSpans,
  IRPlacement,
  MaterialAppearance,
  SourceSpan,
} from '../shared/ir.js';

type IRRevolveAxis = 'x' | 'y' | 'z' | IRPlacement;

/** Sweep progression remaps t in [0, 1] using CSS cubic-bezier conventions. */
export type IRRadialCurve =
  | {
      kind:
        | 'natural'
        | 'linear'
        | 'ease'
        | 'ease-in'
        | 'ease-out'
        | 'ease-in-out'
        | 'step-start'
        | 'step-end';
    }
  | { kind: 'cubic-bezier'; x1: number; y1: number; x2: number; y2: number };

/** Face labels can remain symbolic until the bridge can measure the built geometry. */
export type IRRadialExtent =
  | { kind: 'angle-length'; angleDeg: number; lengthMm: number }
  | { kind: 'between'; a: IRFaceLabel; b: IRFaceLabel }
  | {
      kind: 'placement-bridge';
      from: IRPlacement;
      to: IRPlacement;
      guidePathName: string | null;
    };

export type IRRadialDirection = 'ccw' | 'cw';

export type IRRadialExtrude = {
  kind: 'radial_extrude';
  objName: string;
  sketchName: string;
  axis: IRRevolveAxis;
  extent: IRRadialExtent;
  curve: IRRadialCurve;
  direction: IRRadialDirection;
  startDeg: number;
  twistDeg: number;
  taperDeg: number;
  radius: number;
  sections: number | null;
  from: IRPlacement | null;
  material?: MaterialAppearance | null;
  paramSpans?: IRParamSpans;
  span: SourceSpan;
};

export type IRRadialCut = {
  kind: 'radial_cut';
  objName: string;
  sketchName: string;
  axis: IRRevolveAxis;
  extent: IRRadialExtent;
  curve: IRRadialCurve;
  direction: IRRadialDirection;
  startDeg: number;
  twistDeg: number;
  taperDeg: number;
  radius: number;
  sections: number | null;
  from: IRPlacement;
  paramSpans?: IRParamSpans;
  span: SourceSpan;
};
