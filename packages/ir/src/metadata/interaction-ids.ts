import type { SourceSpan } from '../shared/ir-core.js';

function normalizedFile(file: string): string {
  return file.includes('\\') ? file.replaceAll('\\', '/') : file;
}

/** Missing ends represent a point at the authored start, including column zero. */
function coordinates(span: SourceSpan): string {
  return `${span.line}:${span.col}:${span.endLine ?? span.line}:${span.endCol ?? span.col}`;
}

/** Slash direction must not change identity when a model moves between platforms. */
export function interactionSpanKey(span: SourceSpan): string {
  return normalizedFile(span.file) + ':' + coordinates(span);
}

/** Escape fields independently so paths, selectors and instance names can
 * contain reserved separators without changing the ID's five fields. */
export function interactionId(
  category: string,
  entrypoint: string,
  span: SourceSpan,
  logicalName: string,
  instancePath = '',
): string {
  const entry = encodeURIComponent(normalizedFile(entrypoint));
  const source =
    span.file === entrypoint
      ? entry
      : encodeURIComponent(normalizedFile(span.file));
  const location = source + '%3A' + encodeURIComponent(coordinates(span));
  const name = encodeURIComponent(logicalName);
  const instance =
    logicalName === instancePath ? name : encodeURIComponent(instancePath);
  return `${encodeURIComponent(category)}|${entry}|${location}|${name}|${instance}`;
}
