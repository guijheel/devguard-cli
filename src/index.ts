import { analyzeProject } from './core/analyzer';
import { resolveScanOptions } from './core/analyzer/options';
import { resolveConfig } from './core/config';
import type { ResolvedConfig } from './core/config';
import { runRules } from './core/rule-engine';
import type { ProjectInfo, RuleIssue, ScanOptions, ScanResult, ScanSummary } from './core/types';
import { SEVERITY_RANK, severityAtLeast } from './core/types';
import { getVersion, TOOL_NAME } from './utils/package-info';
import { rules } from './rules';

export type * from './core/types';
export { SEVERITY_RANK, isSeverity, severityAtLeast } from './core/types';
export { DevGuardError } from './utils/errors';
export type { DevGuardErrorCode } from './utils/errors';
export { getVersion, TOOL_NAME } from './utils/package-info';
export { rules, ruleIds } from './rules';
export {
  CONFIG_FILENAME,
  CONFIG_SCHEMA,
  CONFIG_SCHEMA_URL,
  DEFAULT_CONFIG_CONTENT,
  createPathMatcher,
  normalizeIgnorePattern,
} from './core/config';
export type { DevGuardConfigFile, RuleConfigEntry, RuleSettings } from './core/config';

/**
 * Scans a project and returns every finding at or above the requested severity.
 *
 * The returned object is plain data: it can be serialized, diffed between runs and consumed by
 * other tools. Nothing in the inspected project is modified.
 */
export async function scan(options: ScanOptions = {}): Promise<ScanResult> {
  const startedAt = Date.now();
  const resolved = resolveScanOptions(options);
  const config = await resolveConfig(resolved);

  const project = await analyzeProject(resolved, config);
  const issues = await runRules(project, resolved, rules, config.ruleSettings);

  const filtered = issues
    .filter((issue) => severityAtLeast(issue.severity, config.severity))
    .sort(compareIssues);

  return {
    tool: { name: TOOL_NAME, version: getVersion() },
    project: {
      root: project.root,
      packageManager: project.packageManager,
      frameworks: project.frameworks,
      isMonorepo: project.isMonorepo,
      packageCount: project.packages.length,
      fileCount: project.files.length,
      truncated: project.truncated,
      ignoredSourceCount: project.ignoredSourceCount,
    },
    config: {
      file: config.file?.displayPath ?? null,
      ignorePatterns: config.ignorePatterns.length,
      ignoredRules: [...config.ignoredRules].sort(),
    },
    notes: buildNotes(project, config),
    issues: filtered,
    summary: summarizeIssues(filtered),
    durationMs: Date.now() - startedAt,
  };
}

function buildNotes(project: ProjectInfo, config: ResolvedConfig): string[] {
  const notes: string[] = [];

  const unusedSetting = config.ruleSettings.get('unused-dependency');
  if (project.ignoredSourceCount > 0 && unusedSetting?.enabled !== false) {
    notes.push(
      `${project.ignoredSourceCount} ignored source path(s) were excluded from analysis, so unused-dependency was skipped to avoid false unused reports.`,
    );
  }

  return notes;
}

export function summarizeIssues(issues: readonly RuleIssue[]): ScanSummary {
  const summary: ScanSummary = { error: 0, warning: 0, info: 0, total: issues.length };
  for (const issue of issues) summary[issue.severity] += 1;
  return summary;
}

/** Severity first (errors on top), then file, line and rule id for stable output. */
export function compareIssues(left: RuleIssue, right: RuleIssue): number {
  const severityDifference = SEVERITY_RANK[right.severity] - SEVERITY_RANK[left.severity];
  if (severityDifference !== 0) return severityDifference;

  const fileDifference = (left.file ?? '').localeCompare(right.file ?? '');
  if (fileDifference !== 0) return fileDifference;

  const lineDifference = (left.line ?? 0) - (right.line ?? 0);
  if (lineDifference !== 0) return lineDifference;

  return left.ruleId.localeCompare(right.ruleId);
}
