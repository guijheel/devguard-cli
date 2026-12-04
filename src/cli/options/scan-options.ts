import type { Framework, ScanOptions, ScanSummary, Severity } from '../../core/types';
import { isSeverity } from '../../core/types';
import { isFramework } from '../../core/analyzer/options';
import { DevGuardError } from '../../utils/errors';

export interface RawScanOptions {
  json?: boolean;
  severity?: string;
  framework?: string;
  ci?: boolean;
  color?: boolean;
  config?: string;
  ignore?: string[];
  ignoreRule?: string[];
}

export interface ParsedScanOptions {
  json: boolean;
  ci: boolean;
  color: boolean;
  scan: ScanOptions;
}

export function parseScanOptions(raw: RawScanOptions): ParsedScanOptions {
  const severity = raw.severity;
  if (severity !== undefined && !isSeverity(severity)) {
    throw new DevGuardError(
      'INVALID_OPTION',
      `--severity expects one of: info, warning, error (received "${severity}").`,
    );
  }

  const framework = raw.framework;
  if (framework !== undefined && !isFramework(framework)) {
    throw new DevGuardError(
      'INVALID_OPTION',
      `--framework expects one of: react, next, expo, node (received "${framework}").`,
    );
  }

  return {
    json: raw.json === true,
    ci: raw.ci === true,
    color: raw.color !== false,
    scan: {
      framework: framework as Framework | undefined,
      // Undefined means "not specified", so the configuration file (then the built-in default)
      // decides. Commander no longer supplies a default value here.
      minSeverity: severity as Severity | undefined,
      configPath: raw.config,
      ignore: raw.ignore ?? [],
      ignoreRules: splitRuleIds(raw.ignoreRule),
    },
  };
}

/**
 * `--ignore-rule` accepts repeated flags and comma-separated lists:
 * `--ignore-rule unused-script --ignore-rule oversized-dependency,unused-script`.
 */
export function splitRuleIds(values: readonly string[] | undefined): string[] {
  const ids = (values ?? []).flatMap((value) => value.split(','));
  return [...new Set(ids.map((id) => id.trim()).filter((id) => id !== ''))];
}

/**
 * Exit code 1 means "findings at or above the failure threshold". Errors always fail the run;
 * `--ci` also fails on warnings.
 */
export function computeExitCode(summary: ScanSummary, options: { ci: boolean }): number {
  if (summary.error > 0) return 1;
  if (options.ci && summary.warning > 0) return 1;
  return 0;
}
