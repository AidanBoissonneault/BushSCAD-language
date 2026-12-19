import type { RevolveAxisRef } from '@bushscad/ir';
import type { Parser } from '../core/parser.js';

/** A dotted axis letter is an object name, even when it matches a global axis. */
export function parseAxisRef(p: Parser): RevolveAxisRef {
  const first = p.expect('IDENT');
  if (
    (first.value === 'x' || first.value === 'y' || first.value === 'z') &&
    !p.check('DOT')
  ) {
    return first.value;
  }
  return p.parseFaceRefFromIdent(first);
}
