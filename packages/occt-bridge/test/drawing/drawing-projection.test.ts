import type { DrawingOutputIR } from '@bushscad/ir';
import { buildDrawingResults } from '../../src/drawing/build-drawings.js';
import { describe, expect, it, vi } from 'vitest';
import {
  computeViewBounds,
  projectShapeToClassifiedEdges,
  projectShapeToFaces,
} from '../../src/drawing/drawing-projection.js';
import { sampleWireToPoints } from '../../src/drawing/drawing-edge-sampling.js';
import { writeDxf } from '../../src/export/dxf-writer.js';
import { writeSvg } from '../../src/export/svg-writer.js';
import {
  buildExtentDimension,
  buildPointToFaceDimension,
} from '../../src/drawing/drawing-dimensions.js';

type Point3 = [number, number, number];

function point([x, y, z]: Point3) {
  return { X: () => x, Y: () => y, Z: () => z, delete: () => undefined };
}

function edge(a: Point3, b: Point3) {
  return {
    _first: { _point: point(a) },
    _last: { _point: point(b) },
    delete: () => undefined,
  };
}

/** Wires compare by handle identity when matching the outer profile. */
function wire(edges: unknown[]) {
  const self = {
    _edges: edges,
    delete: () => undefined,
    IsSame: (other: unknown) => other === self,
  };
  return self;
}

/** A reversed outer edge and an inner ring exercise traversal and hole handling. */
function makePlateShape() {
  const outer = wire([
    edge([0, 0, 10], [60, 0, 10]),
    edge([60, 40, 10], [60, 0, 10]),
    edge([60, 40, 10], [0, 40, 10]),
    edge([0, 0, 10], [0, 40, 10]),
  ]);
  const hole = wire([
    edge([34, 20, 10], [30, 24, 10]),
    edge([30, 24, 10], [26, 20, 10]),
    edge([26, 20, 10], [30, 16, 10]),
    edge([30, 16, 10], [34, 20, 10]),
  ]);
  const top = {
    _normal: [0, 0, 1],
    _center: point([30, 20, 10]),
    _outer: outer,
    _wires: [outer, hole],
    _edges: [...outer._edges, ...hole._edges],
    delete: () => undefined,
  };
  return { _faces: [top], _edges: top._edges };
}

/** Each traversal needs a fresh cursor even when a projection reuses the same shape. */
function explorer(items: unknown[]) {
  let index = 0;
  return {
    More: () => index < items.length,
    Next: () => {
      index++;
    },
    Current: () => items[index],
    delete: () => undefined,
  };
}

/** Expose the same traversal and measurement calls as the projection pipeline. */
function makeOc() {
  return {
    TopAbs_ShapeEnum: {
      TopAbs_FACE: 4,
      TopAbs_WIRE: 5,
      TopAbs_EDGE: 6,
      TopAbs_SHAPE: 0,
    },
    TopAbs_Orientation: { TopAbs_REVERSED: 1 },
    TopExp: {
      FirstVertex: (e: { _first: unknown }) => e._first,
      LastVertex: (e: { _last: unknown }) => e._last,
    },
    TopExp_Explorer_2: function (
      shape: { _faces?: unknown[]; _wires?: unknown[]; _edges?: unknown[] },
      type: number,
    ) {
      if (type === 4) return explorer(shape._faces ?? []);
      if (type === 5) return explorer(shape._wires ?? []);
      return explorer(shape._edges ?? []);
    },
    TopoDS: {
      Face_1: (v: unknown) => v,
      Wire_1: (v: unknown) => v,
      Edge_1: (v: unknown) => v,
    },
    BRepTools: { OuterWire: (face: { _outer: unknown }) => face._outer },
    BRep_Tool: { Pnt: (vertex: { _point: unknown }) => vertex._point },
    BRepGProp_Face_2: function (face: { _normal: Point3 }) {
      return {
        Bounds: (
          u1: { current: number },
          u2: { current: number },
          v1: { current: number },
          v2: { current: number },
        ) => {
          u1.current = 0;
          u2.current = 1;
          v1.current = 0;
          v2.current = 1;
        },
        Normal: (
          _u: number,
          _v: number,
          _p: unknown,
          out: { X?: () => number; Y?: () => number; Z?: () => number },
        ) => {
          const [x, y, z] = face._normal;
          out.X = () => x;
          out.Y = () => y;
          out.Z = () => z;
        },
        delete: () => undefined,
      };
    },
    gp_Pnt_1: function () {
      return { delete: () => undefined };
    },
    gp_Vec_1: function () {
      return { X: () => 0, Y: () => 0, Z: () => 0, delete: () => undefined };
    },
    GProp_GProps_1: function () {
      return {
        _center: point([0, 0, 0]),
        CentreOfMass() {
          return this._center;
        },
        delete: () => undefined,
      };
    },
    BRepGProp: {
      SurfaceProperties_1: (
        face: { _center: unknown },
        props: { _center: unknown },
      ) => {
        props._center = face._center;
      },
    },
  };
}

describe('drawing projection', () => {
  it('reuses bounds for aliases, dimensions and views only during one build', () => {
    const shape = makePlateShape();
    const shapes = new Map([
      ['plate', shape],
      ['alias', shape],
    ]);
    const oc = {
      ...makeOc(),
      BRepBndLib: { Add: vi.fn() },
      Bnd_Box_1: class {
        Get(...args: { current: number }[]) {
          [0, 0, 0, 60, 40, 10].forEach((value, i) => {
            args[i].current = value;
          });
        }
        delete() {}
      },
    };
    const drawing: DrawingOutputIR = {
      name: 'plate view',
      view: { objName: 'plate', face: 'top', scale: 1 },
      dimensions: [
        { kind: 'obj_extent', objName: 'alias', axis: 'width' },
        { kind: 'obj_extent', objName: 'unavailable', axis: 'height' },
        {
          kind: 'point_to_face',
          fromObjName: 'plate',
          fromFace: 'center',
          toObjName: 'alias',
          toFace: 'left',
        },
      ],
      exportDxfPath: 'view.dxf',
      exportSvgPath: 'view.svg',
      span: { file: 'view.bscd', line: 2, col: 1 },
    };
    const build = () =>
      buildDrawingResults(
        oc,
        { drawings: [drawing, { ...drawing, name: 'another' }] },
        shapes,
        new Map(),
      );
    const result = build();
    expect(result.map((d) => d.errors)).toEqual([[], []]);
    expect(result[0].svgContent).toBeTruthy();
    expect(result[0].dxfContent).toBeTruthy();
    expect(oc.BRepBndLib.Add).toHaveBeenCalledOnce();

    oc.BRepBndLib.Add.mockImplementationOnce(() => {
      throw new Error('bad bounds');
    });
    const [failed, retry] = build();
    expect(failed.errors[0].message).toContain('bad bounds');
    expect(retry).toEqual(result[1]);
    expect(oc.BRepBndLib.Add).toHaveBeenCalledTimes(3);
  });

  it('joins sampled wire edges in traversal order when edge directions differ', () => {
    const points = sampleWireToPoints(
      makeOc(),
      wire([edge([0, 0, 10], [10, 0, 10]), edge([20, 0, 10], [10, 0, 10])]),
      'top',
    );

    expect(points).toEqual([
      [0, 0],
      [10, 0],
      [20, 0],
    ]);
  });

  it('exports a top view with cut-hole detail and both dimensions', () => {
    const oc = makeOc();
    const shape = makePlateShape();
    const { visible, hidden } = projectShapeToClassifiedEdges(oc, shape, 'top');
    const faces = projectShapeToFaces(oc, shape, 'top', '#D0D0D0');
    const bounds = computeViewBounds([...visible, ...hidden]);
    const dims = [
      buildExtentDimension(
        { xMin: 0, xMax: 60, yMin: 0, yMax: 40, zMin: 0, zMax: 10 },
        'width',
        'top',
        6,
      ),
      buildPointToFaceDimension([30, 20], [0, 20], 6),
    ];

    expect(faces).toHaveLength(1);
    expect(faces[0].innerRings).toHaveLength(1);
    expect(faces[0].outerPoints).toEqual([
      [0, 0],
      [60, 0],
      [60, 40],
      [0, 40],
      [0, 0],
    ]);
    expect(visible).toHaveLength(8);

    const svg = writeSvg(visible, hidden, faces, dims, bounds, 1);
    expect(svg).toContain('fill-rule="evenodd"');
    expect(svg).toContain('30.0');
    expect(svg).toContain('60.0');

    const dxf = writeDxf(visible, dims, bounds, 1);
    expect(dxf.match(/\n0\nLINE/g)?.length).toBeGreaterThanOrEqual(10);
    expect(dxf).toContain('60.0');
    expect(dxf).toContain('30.0');
  });
});
