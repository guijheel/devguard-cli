import type { Framework, Severity } from '../types';
import { isSeverity } from '../types';
import { DevGuardError } from '../../utils/errors';
import { ruleIds } from '../../rules';
import { normalizeIgnorePattern } from './ignore';
import { RULE_OPTION_DEFINITIONS, isPlainObject } from './rule-options';
import type { DevGuardConfigFile, RuleConfigEntry } from './types';

const KNOWN_RULES = new Set(ruleIds);
const FRAMEWORKS: ReadonlySet<string> = new Set<Framework>(['react', 'next', 'expo', 'node']);
const TOP_LEVEL_KEYS: ReadonlySet<string> = new Set([
  '$schema',
  'framework',
  'severity',
  'ignore',
  'ignoreRules',
  'rules',
]);
const RULE_KEYS: ReadonlySet<string> = new Set(['enabled', 'severity', 'options']);

/**
 * Validates a parsed configuration object.
 *
 * Unknown properties are errors, not warnings: a silent typo such as `ignoreRule` would leave a
 * team believing a rule is disabled while it is not. All problems are collected and reported at
 * once so that a broken configuration can be fixed in one pass.
 */
export function validateConfigFile(raw: unknown, sourceLabel: string): DevGuardConfigFile {
  const errors: string[] = [];

  if (!isPlainObject(raw)) {
    throw invalidConfig(sourceLabel, ['the configuration must be a JSON object.']);
  }

  for (const key of Object.keys(raw)) {
    if (!TOP_LEVEL_KEYS.has(key)) {
      errors.push(
        `"${key}" is not a supported property. Supported properties: ${[...TOP_LEVEL_KEYS].join(', ')}.`,
      );
    }
  }

  if (raw.$schema !== undefined && typeof raw.$schema !== 'string') {
    errors.push('"$schema" must be a string URL.');
  }

  if (raw.framework !== undefined) {
    if (typeof raw.framework !== 'string') {
      errors.push('"framework" must be "auto", "react", "next", "expo" or "node".');
    } else if (raw.framework !== 'auto' && !FRAMEWORKS.has(raw.framework)) {
      errors.push(
        `"framework" must be "auto", "react", "next", "expo" or "node" (received "${raw.framework}").`,
      );
    }
  }

  if (raw.severity !== undefined) {
    if (typeof raw.severity !== 'string' || !isSeverity(raw.severity)) {
      errors.push(
        `"severity" must be "info", "warning" or "error" (received "${String(raw.severity)}").`,
      );
    }
  }

  validateStringArray(raw.ignore, 'ignore', errors, (value, path) => {
    try {
      normalizeIgnorePattern(value);
    } catch (error) {
      errors.push(`${path} is invalid: ${(error as Error).message}`);
    }
  });

  validateStringArray(raw.ignoreRules, 'ignoreRules', errors, (value, path) => {
    if (!KNOWN_RULES.has(value)) {
      errors.push(`${path} references unknown rule "${value}". ${availableRules()}`);
    }
  });

  if (raw.rules !== undefined) {
    if (!isPlainObject(raw.rules)) {
      errors.push('"rules" must be an object keyed by rule id.');
    } else {
      for (const [ruleId, entry] of Object.entries(raw.rules)) {
        validateRuleEntry(ruleId, entry, errors);
      }
    }
  }

  for (const key of ['ignore', 'ignoreRules'] as const) {
    const value = raw[key];
    if (Array.isArray(value) && new Set(value).size !== value.length) {
      errors.push(`"${key}" contains duplicate entries.`);
    }
  }

  if (errors.length > 0) throw invalidConfig(sourceLabel, errors);

  return {
    $schema: raw.$schema as string | undefined,
    framework: raw.framework as DevGuardConfigFile['framework'],
    severity: raw.severity as Severity | undefined,
    ignore: raw.ignore as string[] | undefined,
    ignoreRules: raw.ignoreRules as string[] | undefined,
    rules: raw.rules as Record<string, RuleConfigEntry> | undefined,
  };
}

/** Validates rule ids passed on the command line. */
export function assertKnownRuleIds(
  ids: readonly string[],
  label: string,
  code: 'INVALID_OPTION' | 'INVALID_CONFIG' = 'INVALID_OPTION',
): void {
  const unknown = ids.filter((id) => !KNOWN_RULES.has(id));
  if (unknown.length === 0) return;

  throw new DevGuardError(
    code,
    `${label}: unknown rule ${unknown.map((id) => `"${id}"`).join(', ')}. ${availableRules()}`,
  );
}

function validateRuleEntry(ruleId: string, entry: unknown, errors: string[]): void {
  const path = `rules.${ruleId}`;

  if (!KNOWN_RULES.has(ruleId)) {
    errors.push(`${path} references unknown rule "${ruleId}". ${availableRules()}`);
    return;
  }

  if (!isPlainObject(entry)) {
    errors.push(`${path} must be an object with "enabled", "severity" or "options".`);
    return;
  }

  for (const key of Object.keys(entry)) {
    if (!RULE_KEYS.has(key)) {
      errors.push(
        `${path}.${key} is not supported. Allowed properties: enabled, severity, options.`,
      );
    }
  }

  if (entry.enabled !== undefined && typeof entry.enabled !== 'boolean') {
    errors.push(`${path}.enabled must be true or false.`);
  }

  if (entry.severity !== undefined) {
    if (typeof entry.severity !== 'string' || !isSeverity(entry.severity)) {
      errors.push(`${path}.severity must be "info", "warning" or "error".`);
    }
  }

  if (entry.options !== undefined) {
    const definition = RULE_OPTION_DEFINITIONS[ruleId];
    if (!definition) {
      errors.push(`${path}.options is not supported: rule "${ruleId}" has no options.`);
      return;
    }
    definition.validate(entry.options, `${path}.options`, errors);
  }
}

function validateStringArray(
  value: unknown,
  key: string,
  errors: string[],
  validateItem: (item: string, path: string) => void,
): void {
  if (value === undefined) return;

  if (!Array.isArray(value)) {
    errors.push(`"${key}" must be an array of strings.`);
    return;
  }

  value.forEach((item, index) => {
    const path = `"${key}[${index}]"`;
    if (typeof item !== 'string') {
      errors.push(`${path} must be a string.`);
      return;
    }
    if (item.trim() === '') {
      errors.push(`${path} must not be empty.`);
      return;
    }
    validateItem(item, path);
  });
}

function availableRules(): string {
  return `Run \`devguard rules\` to list valid rule ids.`;
}

function invalidConfig(sourceLabel: string, errors: readonly string[]): DevGuardError {
  return new DevGuardError(
    'INVALID_CONFIG',
    `Invalid configuration in ${sourceLabel}:\n${errors.map((error) => `  - ${error}`).join('\n')}\nRun \`devguard config init\` to generate a valid configuration.`,
  );
}
