/**
 * The immutable snapshot produced by the analyzers and consumed by every rule.
 *
 * Nothing in this model holds file contents: the snapshot is designed to stay small enough for
 * large repositories, so that import graphs and manifests can be kept in memory safely.
 */
import type { Severity } from './severity';

export type { Severity } from './severity';
export { SEVERITY_RANK, isSeverity, severityAtLeast } from './severity';

export type Framework = 'react' | 'next' | 'expo' | 'node';

export type PackageManager = 'npm' | 'pnpm' | 'yarn' | 'bun' | 'unknown';

export type DependencySection =
  'dependencies' | 'devDependencies' | 'peerDependencies' | 'optionalDependencies';

export interface PackageManifest {
  name?: string;
  version?: string;
  private?: boolean;
  type?: string;
  bin?: string | Record<string, string>;
  description?: string;
  license?: string;
  author?: string | { name?: string };
  keywords?: string[];
  repository?: string | { type?: string; url?: string };
  engines?: Record<string, string>;
  workspaces?: string[] | { packages?: string[] };
  packageManager?: string;
  scripts?: Record<string, string>;
  dependencies?: Record<string, string>;
  devDependencies?: Record<string, string>;
  peerDependencies?: Record<string, string>;
  optionalDependencies?: Record<string, string>;
  imports?: Record<string, unknown>;
}

export interface DependencyDeclaration {
  name: string;
  range: string;
  section: DependencySection;
}

export type ImportKind = 'import' | 'export' | 'require' | 'dynamic-import';

export type ImportTarget =
  | 'relative'
  | 'absolute'
  | 'alias'
  | 'bare'
  | 'builtin'
  | 'workspace'
  | 'virtual'
  | 'subpath-import';

export interface AnalyzedImport {
  /** `null` for computed dynamic imports such as `import(somePath)`. */
  specifier: string | null;
  kind: ImportKind;
  typeOnly: boolean;
  /** False when the specifier is an expression instead of a string literal. */
  literal: boolean;
  /** 1-based. */
  line: number;
  /** 1-based. */
  column: number;
  target: ImportTarget;
  /** Set for `bare` and `workspace` targets. */
  packageName?: string;
  /** Set for `relative`, `absolute` and `alias` targets; `null` when resolution failed. */
  resolvedPath?: string | null;
  /** Meaningful for `relative`, `absolute` and `alias` targets. */
  resolved: boolean;
}

export type FileKind = 'source' | 'test' | 'config' | 'generated';

export interface AnalyzedFile {
  absolutePath: string;
  /** POSIX-style path relative to the project root. */
  relativePath: string;
  kind: FileKind;
  /** True when the TypeScript parser handled the file (the fallback extractor is used otherwise). */
  parsed: boolean;
  imports: AnalyzedImport[];
  /** Packages referenced through `/// <reference types="…" />` directives. */
  referenceTypes: string[];
  /** Directory of the workspace package that owns the file. */
  packageDirectory: string;
}

export interface TsconfigPathMapping {
  alias: string;
  targets: string[];
  resolvedTargets: Array<{ target: string; absolutePath: string; exists: boolean }>;
}

export interface TsconfigInfo {
  absolutePath: string;
  relativePath: string;
  strict: boolean;
  moduleName: string | null;
  moduleResolutionName: string | null;
  baseUrl: string | null;
  paths: Record<string, string[]> | null;
  /** Explicit `compilerOptions.types`; `null` means TypeScript includes every `@types` package. */
  types: string[] | null;
  pathMappings: TsconfigPathMapping[];
}

export interface AnalyzedPackage {
  name: string;
  directory: string;
  /** POSIX-style path relative to the project root; `.` for the root package. */
  relativeDirectory: string;
  manifestPath: string;
  manifest: PackageManifest;
  dependencies: DependencyDeclaration[];
  scripts: Record<string, string>;
  tsconfig: TsconfigInfo | null;
  isRoot: boolean;
}

export interface AnalyzedConfigFile {
  relativePath: string;
  text: string;
}

export interface ProjectInfo {
  root: string;
  packageManager: PackageManager;
  /** Lockfile that decided the package manager, relative to the root. */
  lockfile: string | null;
  frameworks: Framework[];
  isMonorepo: boolean;
  packages: AnalyzedPackage[];
  files: AnalyzedFile[];
  configFiles: AnalyzedConfigFile[];
  tsconfigs: TsconfigInfo[];
  nodeModules: boolean;
  /** True when the file limit was reached; dependency usage is then incomplete. */
  truncated: boolean;
  /**
   * Ignored paths that may contain source files, counted without reading them: excluded source
   * files plus excluded directories that are not build output. Their imports are not part of usage.
   */
  ignoredSourceCount: number;
  durationMs: number;
}

export interface ScanOptions {
  cwd?: string;
  framework?: Framework;
  minSeverity?: Severity;
  /** Explicit configuration file; defaults to `devguard.config.json` at the project root. */
  configPath?: string;
  /** Extra ignore globs, merged with the configuration file. */
  ignore?: string[];
  /** Rule ids to skip, merged with the configuration file. */
  ignoreRules?: string[];
  maxFiles?: number;
  maxFileSizeBytes?: number;
  oversizedDependencyBytes?: number;
}

export interface ResolvedScanOptions {
  cwd: string;
  /** CLI/programmatic framework override; `null` when not provided. */
  framework: Framework | null;
  /** CLI/programmatic severity override; `null` when not provided. */
  minSeverity: Severity | null;
  configPath: string | null;
  ignore: string[];
  ignoreRules: string[];
  maxFiles: number;
  maxFileSizeBytes: number;
  oversizedDependencyBytes: number;
}

export type RuleCategory = 'dependencies' | 'imports' | 'scripts' | 'typescript' | 'metadata';

export interface RuleIssueInput {
  message: string;
  /** POSIX-style path relative to the project root. */
  file?: string;
  line?: number;
  column?: number;
  recommendation?: string;
  details?: string;
  /** Rules may lower (or raise) the default severity of a single finding. */
  severity?: Severity;
  packageName?: string;
}

export interface RuleContext {
  project: ProjectInfo;
  options: ResolvedScanOptions;
  /** Validated rule-specific options from the configuration file. */
  ruleOptions: Record<string, unknown>;
  report(issue: RuleIssueInput): void;
}

export interface RuleDefinition {
  /** Stable, kebab-case identifier, e.g. `unused-dependency`. */
  id: string;
  title: string;
  description: string;
  /** Default severity of findings produced by this rule. */
  severity: Severity;
  category: RuleCategory;
  /** Default recommendation shown for findings. */
  recommendation: string;
  /** Documentation reference: a URL to this rule's section in `docs/RULES.md`. */
  docs: string;
  run(context: RuleContext): void | Promise<void>;
}

export interface RuleIssue {
  ruleId: string;
  severity: Severity;
  title: string;
  category: RuleCategory;
  message: string;
  recommendation: string;
  docs: string;
  file?: string;
  line?: number;
  column?: number;
  details?: string;
  packageName?: string;
}

export interface ScanSummary {
  error: number;
  warning: number;
  info: number;
  total: number;
}

export interface ScanResult {
  tool: { name: string; version: string };
  project: {
    root: string;
    packageManager: PackageManager;
    frameworks: Framework[];
    isMonorepo: boolean;
    packageCount: number;
    fileCount: number;
    truncated: boolean;
    ignoredSourceCount: number;
  };
  config: {
    /** Configuration file used for this scan, relative to the project root when inside it. */
    file: string | null;
    ignorePatterns: number;
    ignoredRules: string[];
  };
  /** Explanations for behaviour that would otherwise be silent. */
  notes: string[];
  issues: RuleIssue[];
  summary: ScanSummary;
  durationMs: number;
}
