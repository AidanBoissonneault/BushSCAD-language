type DisplayOptions = {
  width: number;
  height: number;
  json: boolean;
};

type ModelOptions = DisplayOptions & {
  filePath: string;
  env: Record<string, string>;
};

type ReportOptions = ModelOptions & {
  outDir: string;
  failOnWarning: boolean;
};

export type AnalyzeCommand = ReportOptions & { kind: 'analyze' };
export type CompareCommand = ReportOptions & {
  kind: 'compare';
  baseline: string;
};
export type BaselineCommand = ModelOptions & { kind: 'baseline'; name: string };
export type SuiteCommand = DisplayOptions & {
  kind: 'suite';
  suiteRoot: string;
  outDir: string;
};

export type ParsedCommand =
  | AnalyzeCommand
  | BaselineCommand
  | CompareCommand
  | SuiteCommand
  | { kind: 'error'; message: string };

/** Required flags depend on the command and are checked after tokenization. */
export type CommonArgs = ModelOptions & {
  outDir: string | null;
  name: string | null;
  baseline: string | null;
  failOnWarning: boolean;
};
