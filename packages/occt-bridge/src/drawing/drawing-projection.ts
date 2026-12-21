export type Edge2DSegment = {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
};

export type ViewBounds = {
  xMin: number;
  xMax: number;
  yMin: number;
  yMax: number;
  width: number;
  height: number;
};

/** Both export formats use the same dimension endpoints and witness lines. */
export type Dim2D = {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  value: number;
  label: string;
  w1x1: number;
  w1y1: number;
  w1x2: number;
  w1y2: number;
  w2x1: number;
  w2y1: number;
  w2x2: number;
  w2y2: number;
};

/** Inner rings preserve holes when projected faces are filled. */
export type Face2DPolygon = {
  outerPoints: [number, number][];
  innerRings: [number, number][][];
  color: string;
  depth: number;
};

export { readShapeBounds, type ShapeBounds } from '../core/shape-bounds.js';

export {
  computeViewBounds,
  getFacePoint,
  buildExtentDimension,
  buildPointToFaceDimension,
} from './drawing-dimensions.js';
export {
  projectShapeToClassifiedEdges,
  projectShapeToFaces,
} from './drawing-face-projection.js';
