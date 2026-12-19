import type { ASTSourceSpan, Expr, PathSegment, PathItem } from '@bushscad/ir';
import type { Parser } from '../core/parser.js';
import { expectName, isNameToken } from '../expressions/parse-names.js';

import {
  linePointError,
  missingPoint,
  parseExprList,
  parseArcArgs,
  parseLinePoints,
} from './parse-path-points.js';

/** A line array expands into individually addressable segments, all sharing the source item span. */
export function parsePathItem(p: Parser, items: PathItem[]): void {
  const start = p.peek().span;
  const construction = isConstructionPrefix(p);
  const plant = Boolean(p.eat('PLANT'));
  let name: string | undefined;
  if (isNameToken(p.peek()) && p.peek(1).kind === 'ASSIGN') {
    name = expectName(p).value;
    p.expect('ASSIGN');
  } else if (plant)
    p.addError(
      'Planted sketch elements must be named. Use plant name = line(...).',
      start,
    );
  const segments = parsePathSegment(p);
  const span = p.spanFrom(start);
  for (let index = 0; index < segments.length; index++) {
    const segment = segments[index];
    if (name !== undefined)
      items.push({
        kind: 'segment',
        name: index === 0 ? name : `${name}_${index}`,
        construction,
        plant,
        segment,
        span,
      });
    else if (plant)
      items.push({ kind: 'segment', construction, plant, segment, span });
    else items.push({ kind: 'segment', construction, segment, span });
  }
}

function isConstructionPrefix(p: Parser): boolean {
  if (p.peek().kind !== 'IDENT' || p.peek().value !== 'construction') {
    return false;
  }
  p.advance();
  return true;
}

/** Keep the migration diagnostic for move() before the general segment error. */
function parsePathSegment(p: Parser): PathSegment[] {
  if (p.check('LINE')) return parsePathLine(p);
  if (p.check('ARC')) return [parsePathArc(p)];
  const token = p.peek();
  const call =
    token.kind === 'IDENT' && p.peek(1).kind === 'LPAREN' ? token.value : null;
  if (call === 'close') return [parsePathClose(p)];
  if (call === 'move') {
    p.addError(
      'move() is not supported in path(). The first segment establishes the start point.',
      p.peek().span,
    );
  }
  p.fail(
    `Expected line(...), arc(...), or close() in path(), got ${p.peek().kind}`,
    p.peek().span,
  );
}

/** A list expands only when every member is a point. Otherwise report one line error. */
function parsePathLine(p: Parser): PathSegment[] {
  const start = p.advance().span;
  p.expect('LPAREN');
  const args = parseExprList(p);
  p.expect('RPAREN');
  const span = p.spanFrom(start);
  const expanded = expandLinePointArray(args, span);
  if (expanded) return expanded;
  const points = parseLinePoints(args);
  if (points.kind === 'explicit')
    return [
      {
        kind: 'line',
        form: 'explicit',
        start: points.start,
        end: points.end,
        span,
      },
    ];
  if (points.kind === 'invalid') p.addError(linePointError(args), start);
  return [
    {
      kind: 'line',
      form: 'inferred',
      end: points.kind === 'inferred' ? points.end : missingPoint(p),
      span,
    },
  ];
}

function expandLinePointArray(
  args: Expr[],
  span: ASTSourceSpan,
): PathSegment[] | null {
  if (args.length !== 1 || args[0].kind !== 'list') return null;
  const points = args[0].items;
  if (!points.every((point) => point.kind === 'tuple')) return null;
  return points.map((point) => ({
    kind: 'line',
    form: 'inferred',
    end: [point.x, point.y],
    span,
  }));
}

/** Invalid arcs retain a cursor endpoint so later segments can still be parsed. */
function parsePathArc(p: Parser): PathSegment {
  const start = p.advance().span;
  p.expect('LPAREN');
  const arc = parseArcArgs(p);
  p.expect('RPAREN');

  if (!arc) {
    p.addError(
      'arc() in path() expects an endpoint, two endpoints, or an endpoint/radius pair. Use point tuples for explicit endpoints.',
      start,
    );
    const fallback = missingPoint(p);
    return {
      kind: 'arc',
      form: 'inferred',
      end: fallback,
      direction: 'ccw',
      span: p.spanFrom(start),
    };
  }
  return {
    kind: 'arc',
    form: arc.start ? 'explicit' : 'inferred',
    start: arc.start,
    end: arc.end,
    radius: arc.radius,
    direction: arc.direction,
    span: p.spanFrom(start),
  };
}

function parsePathClose(p: Parser): PathSegment {
  const start = p.advance().span;
  p.expect('LPAREN');
  p.expect('RPAREN');
  return { kind: 'close', span: p.spanFrom(start) };
}
