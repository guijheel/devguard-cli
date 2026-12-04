import type { Framework, Severity } from '../types';
import type { PathMatcher } from './ignore';

export interface RuleConfigEntry {
  enabled?: boolean;
  severity?: Severity;
  options?: Record<string, unknown>;
}

/**
 * The on-disk `devguard.config.json` shape before validation.
 *
 * Every property is optional: an empty object is a valid configuration and keeps every built-in
 * default.
 */
export interface DevGuardConfigFile {
  $schema?: string;
  framework?: Framework | 'auto';
  severity?: Severity;
  ignore?: string[];
  ignoreRules?: string[];
  rules?: Record<string, RuleConfigEntry>;
}

/** Effective settings for one rule after defaults, file configuration and CLI overrides. */
export interface RuleSettings {
  enabled: boolean;
  /**
   * Severity configured for this rule, or `null` when the rule decides.
   *
   * `null` keeps per-finding severity adjustments (for example a missing dependency that is only
   * imported from tests) intact; an explicit value replaces the severity of every finding.
   */
  severity: Severity | null;
  options: Record<string, unknown>;
}

export interface ResolvedConfig {
  projectRoot: string;
  file: { absolutePath: string; displayPath: string } | null;
  /** `null` means automatic framework detection. */
  framework: Framework | null;
  /** Minimum severity reported and applied to findings. */
  severity: Severity;
  ignorePatterns: string[];
  matcher: PathMatcher;
  ignoredRules: ReadonlySet<string>;
  ruleSettings: ReadonlyMap<string, RuleSettings>;
}
