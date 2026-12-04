import { ruleIds } from '../../rules';
import { RULE_OPTION_SCHEMAS } from './rule-options';

export const CONFIG_FILENAME = 'devguard.config.json';

/** Published location of the JSON schema, used by `devguard config init`. */
export const CONFIG_SCHEMA_URL =
  'https://raw.githubusercontent.com/guijheel/devguard-cli/main/schema/config.schema.json';

const SEVERITY_ENUM = ['info', 'warning', 'error'];

function ruleSchema(ruleId: string): Record<string, unknown> {
  const options = RULE_OPTION_SCHEMAS[ruleId];

  return {
    type: 'object',
    additionalProperties: false,
    description: `Settings for the "${ruleId}" rule.`,
    properties: {
      enabled: {
        type: 'boolean',
        description: 'Set to false to skip this rule entirely.',
      },
      severity: {
        type: 'string',
        enum: SEVERITY_ENUM,
        description: 'Report findings of this rule with this severity instead of the default.',
      },
      ...(options
        ? {
            options: {
              ...options,
              description: `Rule-specific options for "${ruleId}".`,
            },
          }
        : {}),
    },
  };
}

/**
 * JSON schema for `devguard.config.json`.
 *
 * `schema/config.schema.json` is generated from this object and a test asserts they stay equal, so
 * editor autocomplete and runtime validation cannot drift apart.
 */
export const CONFIG_SCHEMA: Record<string, unknown> = {
  $schema: 'http://json-schema.org/draft-07/schema#',
  $id: CONFIG_SCHEMA_URL,
  title: 'DevGuard configuration',
  description: 'Configuration for the DevGuard CLI (devguard scan).',
  type: 'object',
  additionalProperties: false,
  properties: {
    $schema: {
      type: 'string',
      description: 'URL of this schema, for editor autocomplete.',
    },
    framework: {
      type: 'string',
      enum: ['auto', 'react', 'next', 'expo', 'node'],
      default: 'auto',
      description:
        'Framework used for detection. "auto" detects it from package.json; any other value asserts the framework and fails when the project does not declare it.',
    },
    severity: {
      type: 'string',
      enum: SEVERITY_ENUM,
      default: 'info',
      description: 'Minimum severity reported and used for findings.',
    },
    ignore: {
      type: 'array',
      description:
        'Glob patterns, relative to the project root, excluded before analysis. Ignoring source files disables unused-dependency, because usage cannot be established then.',
      items: { type: 'string', minLength: 1 },
      uniqueItems: true,
      default: [],
    },
    ignoreRules: {
      type: 'array',
      description: 'Rule ids to skip entirely.',
      items: { type: 'string', enum: [...ruleIds] },
      uniqueItems: true,
      default: [],
    },
    rules: {
      type: 'object',
      additionalProperties: false,
      description:
        'Per-rule settings: enable or disable a rule, override its severity, set options.',
      properties: Object.fromEntries(ruleIds.map((ruleId) => [ruleId, ruleSchema(ruleId)])),
    },
  },
};
