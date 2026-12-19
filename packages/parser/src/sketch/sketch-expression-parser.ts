import type { SketchPrimitive } from '@bushscad/ir';
import type { Parser } from '../core/parser.js';

/** Passing the expression parser into nested paths keeps runtime imports acyclic. */
export type SketchExpressionParser = (parser: Parser) => SketchPrimitive;
