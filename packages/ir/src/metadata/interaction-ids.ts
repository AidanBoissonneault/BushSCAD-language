import type { SourceSpan } from '../shared/ir-core.js';

function normalizedFile(file: string): string {
  return file.replace(/\\/g, '/');
}

/** Slash direction must not change identity when a model moves between platforms. */
export function interactionSpanKey(span: SourceSpan): string {
  return [
    normalizedFile(span.file),
    span.line,
    span.col,
    span.endLine ?? span.line,
    span.endCol ?? span.col,
  ].join(':');
}

/** Authored ranges and instance paths stay stable across changes in mesh order. */
export function interactionId(
  category: string,
  entrypoint: string,
  span: SourceSpan,
  logicalName: string,
  instancePath = '',
): string {
  return [
    category,
    normalizedFile(entrypoint),
    interactionSpanKey(span),
    logicalName,
    instancePath,
  ]
    .map((part) => encodeURIComponent(part))
    .join('|');
}
