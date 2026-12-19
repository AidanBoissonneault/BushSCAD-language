export type {
  AnalyzeCommand,
  BaselineCommand,
  CompareCommand,
  SuiteCommand,
} from './types.js';
import type { CommonArgs, ParsedCommand } from './types.js';

/**
 * Show required arguments for help and invalid command requests.
 */
function usage(): string {
  return [
    'Usage:',
    '  bushscad-analyze-model analyze <file.bscd> --out <dir>',
    '  bushscad-analyze-model baseline <file.bscd> --name <name>',
    '  bushscad-analyze-model compare <file.bscd> --baseline <name> --out <dir>',
    '  bushscad-analyze-model suite <examples/test_suite> --out <dir>',
  ].join('\n');
}

/**
 * Parses the model-analysis CLI arguments.
 * The analyzer is intended for repeatable debugging runs, so invalid command
 * lines should fail before expensive OCCT initialization starts.
 */
export function parseArgs(args: string[]): ParsedCommand {
  const command = args[0];
  if (!command || command === '--help' || command === '-h')
    return { kind: 'error', message: usage() };
  if (
    command !== 'analyze' &&
    command !== 'baseline' &&
    command !== 'compare' &&
    command !== 'suite'
  )
    return {
      kind: 'error',
      message: `Unknown command '${command}'\n\n${usage()}`,
    };
  const parsed = parseCommon(args.slice(1));
  if ('message' in parsed) return { kind: 'error', message: parsed.message };
  const {
    filePath,
    outDir,
    name,
    baseline,
    env,
    width,
    height,
    json,
    failOnWarning,
  } = parsed;
  const display = { width, height, json };
  if (command === 'baseline') {
    if (!name)
      return { kind: 'error', message: 'baseline requires --name <name>' };
    return { kind: command, filePath, name, env, ...display };
  }
  if (command === 'compare' && !baseline)
    return { kind: 'error', message: 'compare requires --baseline <name>' };
  if (!outDir)
    return { kind: 'error', message: `${command} requires --out <dir>` };
  if (command === 'suite')
    return { kind: command, suiteRoot: filePath, outDir, ...display };
  const report = { outDir, env, ...display, failOnWarning };
  if (command === 'analyze') return { kind: command, filePath, ...report };
  return { kind: command, filePath, baseline: baseline!, ...report };
}

/** Read flags in either position and allow exactly one positional path. */
function parseCommon(args: string[]): CommonArgs | { message: string } {
  const result: CommonArgs = {
    filePath: '',
    outDir: null,
    name: null,
    baseline: null,
    env: {},
    width: 1280,
    height: 900,
    json: false,
    failOnWarning: false,
  };
  for (let i = 0; i < args.length; i++) {
    const arg = args[i]!;
    const handled = readOption(args, i, arg, result);
    if (typeof handled === 'string') return { message: handled };
    if (handled !== null) {
      i = handled;
      continue;
    }
    if (arg.startsWith('-')) return { message: `Unknown option '${arg}'` };
    if (result.filePath)
      return { message: `Unexpected extra argument '${arg}'` };
    result.filePath = arg;
  }
  if (!result.filePath) return { message: 'Missing file path' };
  return result;
}

/** Consume flags and both --key=value and --key value forms. Only the first
 * equals sign separates an option, since environment values can contain more. */
function readOption(
  args: string[],
  index: number,
  arg: string,
  result: CommonArgs,
): number | string | null {
  if (arg === '--json' || arg === '--fail-on-warning') {
    if (arg === '--json') result.json = true;
    else result.failOnWarning = true;
    return index;
  }
  const separator = arg.indexOf('=');
  const name = separator < 0 ? arg : arg.slice(0, separator);
  if (!Object.hasOwn(valueOptions, name)) return null;
  const value = separator < 0 ? args[++index] : arg.slice(separator + 1);
  if (!value) return `${name} requires a value`;
  const error = valueOptions[name]!(result, value);
  return typeof error === 'string' ? error : index;
}

const valueOptions: Record<
  string,
  (args: CommonArgs, value: string) => string | void
> = {
  '--out': (args, value) => {
    args.outDir = value;
  },
  '--name': (args, value) => {
    args.name = value;
  },
  '--baseline': (args, value) => {
    args.baseline = value;
  },
  '--width': (args, value) => {
    args.width = Number(value);
  },
  '--height': (args, value) => {
    args.height = Number(value);
  },
  '--env': (args, value) => {
    const eq = value.indexOf('=');
    if (eq <= 0) return '--env requires name=value';
    args.env[value.slice(0, eq)] = value.slice(eq + 1);
  },
};
