import type { ASTSourceSpan } from '../sourceSpan.js';
import type { Expr } from '../expressions.js';
import type { SketchPrimitive } from '../sketchPrimitives.js';
import type { SurfaceOperation } from '../surface.js';

export type Point3D = { x: Expr; y: Expr; z: Expr };

export type PathPrimitive =
  | { kind: 'polyline'; points: Point3D[]; span: ASTSourceSpan }
  | { kind: 'spline'; points: Point3D[]; span: ASTSourceSpan };

/** Named bodies and inline profiles need distinct source ranges for selection errors. */
export type SketchInput =
  | { kind: 'namedSketch'; name: string; span: ASTSourceSpan }
  | {
      kind: 'namedSketchBody';
      sketchName: string;
      bodyName: string;
      span: ASTSourceSpan;
    }
  | {
      kind: 'sketchBodyList';
      sketchName: string;
      bodyNames: string[];
      span: ASTSourceSpan;
    }
  | { kind: 'inlineSketch'; primitive: SketchPrimitive; span: ASTSourceSpan }
  | { kind: 'sketchList'; items: SketchInput[]; span: ASTSourceSpan };

export type PathInput =
  | { kind: 'namedPath'; name: string; span: ASTSourceSpan }
  | { kind: 'inlinePath'; primitive: PathPrimitive; span: ASTSourceSpan };

export type SurfaceInput =
  | { kind: 'namedSurface'; name: string; span: ASTSourceSpan }
  | { kind: 'inlineSurface'; operation: SurfaceOperation; span: ASTSourceSpan };

/** Omitted through and inferred through have different depth semantics. */
export type ThroughTarget =
  | { kind: 'namedThrough'; name: string; span: ASTSourceSpan }
  | { kind: 'inferredThrough'; span: ASTSourceSpan }
  | null;
