import type {
  DrawingDecl,
  DrawingViewDecl,
  DimensionDecl,
  DimensionRef,
  ViewFace,
} from '@bushscad/ir';
import type { Parser } from '../core/parser.js';

const VIEW_FACES = new Set<string>([
  'top',
  'bottom',
  'front',
  'back',
  'left',
  'right',
]);
const EXTENT_AXES = new Set<string>(['width', 'height', 'depth']);

/** Both scale spellings must produce the same numeric view metadata. */
function parseView(p: Parser): DrawingViewDecl {
  const start = p.advance().span;
  const { objName: viewObj, face: viewFace } = parseDotRef(p);

  if (!VIEW_FACES.has(viewFace)) {
    p.addError(
      `Invalid view face '${viewFace}'. Expected: top, bottom, front, back, left, right`,
      p.peek().span,
    );
  }

  let scale: number | null = null;
  if (
    p.peek().kind === 'IDENT' &&
    p.peek().value === 'scale' &&
    p.peek(1).kind === 'COLON'
  ) {
    p.advance();
    p.expect('COLON');
    const numTok = p.expect('NUMBER');
    scale = parseFloat(numTok.value);
  } else if (p.check('NUMBER')) {
    scale = parseFloat(p.advance().value);
  }

  p.requireSemi();
  return {
    objName: viewObj,
    face: viewFace as ViewFace,
    scale,
    span: p.spanFrom(start),
  };
}

/** Only the final segment denotes a face or extent, even for nested objects. */
function parseDotRef(p: Parser): { objName: string; face: string } {
  let objName: string | undefined;
  let face = p.expect('IDENT').value;
  while (p.eat('DOT')) {
    objName = objName === undefined ? face : objName + '.' + face;
    face = p.expect('IDENT').value;
  }
  return { objName: objName ?? '', face };
}

/** A face is legal before a second endpoint. Only standalone dimensions require an extent. */
function parseDimension(p: Parser): DimensionDecl {
  const start = p.advance().span;

  const from = parseDotRef(p);

  let ref: DimensionRef;
  // 'to' is not a keyword — check IDENT value
  if (p.peek().kind === 'IDENT' && p.peek().value === 'to') {
    p.advance();
    const to = parseDotRef(p);
    ref = {
      kind: 'point_to_face',
      fromObjName: from.objName,
      fromFace: from.face,
      toObjName: to.objName,
      toFace: to.face,
    };
  } else {
    if (!EXTENT_AXES.has(from.face)) {
      p.addError(
        `Invalid dimension axis '${from.face}'. For single-ref dimensions use: width, height, depth. For distance dimensions use: obj.face to obj2.face`,
        p.peek().span,
      );
    }
    ref = {
      kind: 'obj_extent',
      objName: from.objName,
      axis: from.face as 'width' | 'height' | 'depth',
    };
  }

  p.requireSemi();
  return { kind: 'dimension', ref, span: p.spanFrom(start) };
}

/** Keep dimensions and exports available for diagnostics even when the view is missing. */
export function parseDrawingDecl(p: Parser): DrawingDecl {
  const start = p.advance().span;

  const nameTok = p.expect('IDENT');
  p.expect('LBRACE');

  let view: DrawingViewDecl | null = null;
  const dimensions: DimensionDecl[] = [];
  let exportDxfPath: string | null = null;
  let exportSvgPath: string | null = null;

  while (!p.check('RBRACE', 'EOF')) {
    const t = p.peek();

    if (t.kind === 'VIEW') {
      if (view !== null) {
        p.addError(
          'A drawing block can only have one view declaration',
          t.span,
        );
      }
      view = parseView(p);
    } else if (t.kind === 'DIMENSION') {
      dimensions.push(parseDimension(p));
    } else if (t.kind === 'EXPORT') {
      p.advance();
      const fmtTok = p.expect('IDENT');
      if (fmtTok.value === 'dxf') {
        exportDxfPath = p.expect('STRING').value;
      } else if (fmtTok.value === 'svg') {
        exportSvgPath = p.expect('STRING').value;
      } else {
        p.addError(
          `Unknown drawing export format '${fmtTok.value}'. Use 'dxf' or 'svg'`,
          fmtTok.span,
        );
      }
      p.requireSemi();
    } else {
      p.addError(`Unexpected token in drawing block: '${t.value}'`, t.span);
      p.advance();
    }
  }

  p.expect('RBRACE');

  if (view === null) {
    p.addError(
      `Drawing '${nameTok.value}' is missing a view declaration`,
      nameTok.span,
    );
    // Return a placeholder that lets parsing continue after the diagnostic.
    view = {
      objName: '',
      face: 'top',
      scale: null,
      span: nameTok.span,
    };
  }

  return {
    kind: 'drawing',
    name: nameTok.value,
    view,
    dimensions,
    exportDxfPath,
    exportSvgPath,
    span: p.spanFrom(start),
  };
}
