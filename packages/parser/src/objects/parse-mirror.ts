import type { MirrorPlane, MirrorStmt } from '@bushscad/ir';
import type { Parser } from '../core/parser.js';
import { fixedCallArgs } from '../expressions/parse-call-arguments.js';
import { parseObjectTargetName } from '../expressions/parse-names.js';

const parseMirrorArgs = fixedCallArgs<Pick<MirrorStmt, 'target' | 'across'>>(
  'mirror',
  {
    target: [parseObjectTargetName, 'target', 'object'],
    across: [parseMirrorPlane, 'across', 'plane'],
  },
);

/** Missing planes recover to X so subsequent statements can still be checked. */
export function parseMirror(p: Parser): MirrorStmt {
  const start = p.advance().span;
  p.expect('LPAREN', 'mirror syntax is mirror(target, across)');
  const args = parseMirrorArgs(p);
  p.expect('RPAREN');
  p.requireSemi();
  const span = p.spanFrom(start);
  if (!args.target) p.addError('mirror() requires target', span);
  if (!args.across) p.addError('mirror() requires across plane', span);
  return {
    kind: 'mirror',
    target: args.target ?? '',
    across: args.across ?? { kind: 'world', axis: 'X' },
    span,
  };
}

/** Uppercase world axes take precedence over face names. */
function parseMirrorPlane(p: Parser): MirrorPlane {
  if (p.eat('PLANE')) {
    p.expect('LPAREN');
    const name = p.expect('IDENT').value;
    p.expect('RPAREN');
    return { kind: 'named', name };
  }
  if (!p.check('IDENT'))
    p.fail('Expected mirror plane reference', p.peek().span);
  const token = p.advance();
  const axis = token.value;
  if (axis === 'X' || axis === 'Y' || axis === 'Z')
    return { kind: 'world', axis };
  return { kind: 'faceRef', ref: p.parseFaceRefFromIdent(token) };
}
