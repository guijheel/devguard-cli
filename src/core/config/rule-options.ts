/**
 * Rule-specific options accepted under `rules["<rule id>"].options`.
 *
 * The definitions live here (rather than in the rules themselves) so that the configuration
 * validator and the JSON schema describe exactly the same contract. Rules read the already
 * validated values through `context.ruleOptions`.
 */
export type RuleOptionValidator = (value: unknown, path: string, errors: string[]) => void;

export interface RuleOptionDefinition {
  /** Supported option keys, used for typo detection. */
  keys: readonly string[];
  schema: Record<string, unknown>;
  validate: RuleOptionValidator;
}

const MAX_SIZE_BYTES = 1024 * 1024 * 1024;

export const RULE_OPTION_DEFINITIONS: Record<string, RuleOptionDefinition> = {
  'unused-dependency': {
    keys: ['ignore'],
    schema: {
      type: 'object',
      additionalProperties: false,
      description:
        'Exceptions for packages that are loaded at runtime and cannot be seen by static analysis.',
      properties: {
        ignore: {
          type: 'array',
          description:
            'Package names to treat as used, e.g. "pino-pretty" or "@scope/*". Exact names or a trailing "/*" wildcard.',
          items: { type: 'string', minLength: 1 },
          uniqueItems: true,
          default: [],
        },
      },
    },
    validate(value, path, errors) {
      if (!isPlainObject(value)) {
        errors.push(`${path} must be an object.`);
        return;
      }

      for (const key of Object.keys(value)) {
        if (key !== 'ignore') {
          errors.push(`${path}.${key} is not supported. Allowed options: ignore.`);
        }
      }

      if (value.ignore === undefined) return;
      if (!Array.isArray(value.ignore)) {
        errors.push(`${path}.ignore must be an array of package names.`);
        return;
      }

      value.ignore.forEach((entry, index) => {
        if (typeof entry !== 'string' || entry.trim() === '') {
          errors.push(`${path}.ignore[${index}] must be a non-empty string.`);
        }
      });
    },
  },
  'oversized-dependency': {
    keys: ['thresholdBytes'],
    schema: {
      type: 'object',
      additionalProperties: false,
      description: 'Size threshold for installed dependency directories.',
      properties: {
        thresholdBytes: {
          type: 'integer',
          minimum: 1,
          maximum: MAX_SIZE_BYTES,
          description: 'Report installed dependencies larger than this many bytes. Default: 5 MiB.',
        },
      },
    },
    validate(value, path, errors) {
      if (!isPlainObject(value)) {
        errors.push(`${path} must be an object.`);
        return;
      }

      for (const key of Object.keys(value)) {
        if (key !== 'thresholdBytes') {
          errors.push(`${path}.${key} is not supported. Allowed options: thresholdBytes.`);
        }
      }

      if (value.thresholdBytes === undefined) return;
      if (
        typeof value.thresholdBytes !== 'number' ||
        !Number.isInteger(value.thresholdBytes) ||
        value.thresholdBytes < 1 ||
        value.thresholdBytes > MAX_SIZE_BYTES
      ) {
        errors.push(
          `${path}.thresholdBytes must be an integer between 1 and ${MAX_SIZE_BYTES} (1 GiB).`,
        );
      }
    },
  },
};

export const RULE_OPTION_KEYS: Record<string, readonly string[]> = Object.fromEntries(
  Object.entries(RULE_OPTION_DEFINITIONS).map(([ruleId, definition]) => [ruleId, definition.keys]),
);

export const RULE_OPTION_SCHEMAS: Record<string, Record<string, unknown>> = Object.fromEntries(
  Object.entries(RULE_OPTION_DEFINITIONS).map(([ruleId, definition]) => [
    ruleId,
    definition.schema,
  ]),
);

export function isPlainObject(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}
