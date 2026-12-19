import type { JointDecl, JointType } from '@bushscad/ir';
import type { Parser } from '../core/parser.js';

const JOINT_TYPES = new Set<string>([
  'fixed',
  'revolute',
  'slider',
  'planar',
  'ball',
]);

/** Require the declaration shape so joint types remain usable as names elsewhere. */
export function isJointDeclStart(p: Parser): boolean {
  return (
    p.check('IDENT') &&
    JOINT_TYPES.has(p.peek().value) &&
    p.peek(1).kind === 'IDENT' &&
    p.peek(2).kind === 'LPAREN'
  );
}

/** The resolver needs a qualified label, without placement modifiers. */
function parseJointRefString(p: Parser): string {
  p.expect('AT_SIGN', 'Joint references must use @object.surface syntax');
  let name = p.expect('IDENT').value;
  while (p.eat('DOT')) name += '.' + p.expect('IDENT').value;
  return name;
}

/** Recover at property boundaries so a bad key cannot hide later limits. */
export function parseJointDecl(p: Parser): JointDecl {
  const start = p.peek().span;
  const typeTok = p.expect('IDENT');
  const jointType = typeTok.value as JointType;
  const name = p.expect('IDENT').value;
  p.expect('LPAREN');
  const sideA = parseJointRefString(p);
  p.expect('COMMA');
  const sideB = parseJointRefString(p);
  p.expect('RPAREN');
  p.expect('LBRACE');

  let limitMin: JointDecl['limitMin'];
  let limitMax: JointDecl['limitMax'];
  let defaultValue: JointDecl['defaultValue'];

  while (!p.check('RBRACE', 'EOF')) {
    const key = p.advance();
    p.expect('ASSIGN');

    switch (key.value) {
      case 'range': {
        limitMin = p.parseExpr();
        // Both dots must be consumed before the upper limit can begin.
        p.expect('DOT');
        p.expect('DOT');
        limitMax = p.parseExpr();
        break;
      }
      case 'default': {
        defaultValue = p.parseExpr();
        break;
      }
      default:
        p.addError(`Unknown ${jointType} property '${key.value}'`, key.span);
        while (!p.check('SEMICOLON', 'RBRACE', 'EOF')) p.advance();
    }
    p.requireSemi();
  }

  p.expect('RBRACE');

  return {
    kind: 'joint',
    name,
    sideA,
    sideB,
    jointType,
    limitMin,
    limitMax,
    defaultValue,
    span: p.spanFrom(start),
  };
}
