import { existsSync, statSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import type { Framework, ResolvedScanOptions, Severity } from '../types';
import { findProjectRoot } from '../project-discovery';
import { rules } from '../../rules';
import { DevGuardError } from '../../utils/errors';
import { toPosix } from '../../utils/paths';
import { createPathMatcher, normalizeIgnorePattern } from './ignore';
import { CONFIG_FILENAME, CONFIG_SCHEMA_URL } from './schema';
import type { DevGuardConfigFile, ResolvedConfig, RuleSettings } from './types';
import { assertKnownRuleIds, validateConfigFile } from './validate';

export { CONFIG_FILENAME, CONFIG_SCHEMA, CONFIG_SCHEMA_URL } from './schema';
export { createPathMatcher, normalizeIgnorePattern, type PathMatcher } from './ignore';
export { RULE_OPTION_DEFINITIONS, RULE_OPTION_KEYS } from './rule-options';
export type { DevGuardConfigFile, ResolvedConfig, RuleConfigEntry, RuleSettings } from './types';

/** Content written by `devguard config init`. Every value equals the built-in default. */
export const DEFAULT_CONFIG_CONTENT: DevGuardConfigFile = {
  $schema: CONFIG_SCHEMA_URL,
  framework: 'auto',
  severity: 'info',
  ignore: [],
  ignoreRules: [],
  rules: {},
};

/**
 * Discovers and loads the configuration, then merges it with CLI options.
 *
 * Precedence (highest wins): CLI arguments, `devguard.config.json`, built-in defaults. The file is
 * only read when it is needed; a missing configuration costs one `existsSync` call.
 */
export async function resolveConfig(options: ResolvedScanOptions): Promise<ResolvedConfig> {
  const projectRoot = findProjectRoot(options.cwd);

  const explicitPath = options.configPath
    ? resolveExplicitConfigPath(options.cwd, options.configPath)
    : null;
  const configPath = explicitPath ?? discoverConfigPath(projectRoot);

  let fileConfig: DevGuardConfigFile = {};
  let file: ResolvedConfig['file'] = null;

  if (configPath) {
    const displayPath = displayPathFor(projectRoot, configPath);
    const text = await readConfigText(configPath, displayPath);
    fileConfig = parseConfigText(text, displayPath);
    file = { absolutePath: configPath, displayPath };
  }

  assertKnownRuleIds(options.ignoreRules, '--ignore-rule');

  const cliPatterns = options.ignore.map((pattern) => {
    try {
      return normalizeIgnorePattern(pattern);
    } catch (error) {
      throw new DevGuardError('INVALID_OPTION', `--ignore ${(error as Error).message}`);
    }
  });

  const ignorePatterns = dedupe([...(fileConfig.ignore ?? []), ...cliPatterns]);
  const ignoredRules = new Set([...(fileConfig.ignoreRules ?? []), ...options.ignoreRules]);

  const framework: Framework | null =
    options.framework ??
    (fileConfig.framework && fileConfig.framework !== 'auto' ? fileConfig.framework : null);

  const severity: Severity = options.minSeverity ?? fileConfig.severity ?? 'info';

  const ruleSettings = new Map<string, RuleSettings>();
  for (const rule of rules) {
    const entry = fileConfig.rules?.[rule.id];
    ruleSettings.set(rule.id, {
      enabled: ignoredRules.has(rule.id) ? false : (entry?.enabled ?? true),
      severity: entry?.severity ?? null,
      options: entry?.options ?? {},
    });
  }

  return {
    projectRoot,
    file,
    framework,
    severity,
    ignorePatterns,
    matcher: createPathMatcher(ignorePatterns),
    ignoredRules,
    ruleSettings,
  };
}

function discoverConfigPath(projectRoot: string): string | null {
  const candidate = path.join(projectRoot, CONFIG_FILENAME);
  return existsSync(candidate) ? candidate : null;
}

function resolveExplicitConfigPath(cwd: string, configPath: string): string {
  const absolutePath = path.resolve(cwd, configPath);

  if (!existsSync(absolutePath)) {
    throw new DevGuardError('INVALID_CONFIG', `Configuration file not found: ${absolutePath}`);
  }
  if (!statSync(absolutePath).isFile()) {
    throw new DevGuardError(
      'INVALID_CONFIG',
      `Configuration path is not a file: ${absolutePath}. Pass the path of a JSON configuration file.`,
    );
  }

  return absolutePath;
}

async function readConfigText(absolutePath: string, displayPath: string): Promise<string> {
  try {
    return await readFile(absolutePath, 'utf8');
  } catch (error) {
    throw new DevGuardError('INVALID_CONFIG', `Unable to read ${displayPath}.`, { cause: error });
  }
}

function parseConfigText(text: string, displayPath: string): DevGuardConfigFile {
  let raw: unknown;

  try {
    raw = JSON.parse(text);
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    throw new DevGuardError(
      'INVALID_CONFIG',
      `Unable to parse ${displayPath}: ${message}\nConfiguration files must be strict JSON: no comments, no trailing commas.`,
    );
  }

  return validateConfigFile(raw, displayPath);
}

function displayPathFor(projectRoot: string, absolutePath: string): string {
  const relative = path.relative(projectRoot, absolutePath);
  if (relative === '' || relative.startsWith('..') || path.isAbsolute(relative)) {
    return toPosix(absolutePath);
  }
  return toPosix(relative);
}

function dedupe(values: readonly string[]): string[] {
  return [...new Set(values)];
}
