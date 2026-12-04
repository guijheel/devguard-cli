import { describe, expect, it } from 'vitest';
import { validateConfigFile } from '../../../src/core/config/validate';
import { DevGuardError } from '../../../src/utils/errors';

const LABEL = 'devguard.config.json';

function expectErrors(config: unknown, ...fragments: string[]): string {
  try {
    validateConfigFile(config, LABEL);
  } catch (error) {
    expect(error).toBeInstanceOf(DevGuardError);
    const devGuardError = error as DevGuardError;
    expect(devGuardError.code).toBe('INVALID_CONFIG');

    const message = devGuardError.message;
    expect(message).toContain(LABEL);
    for (const fragment of fragments) {
      expect(message).toContain(fragment);
    }
    return message;
  }

  throw new Error('Expected configuration validation to fail.');
}

describe('validateConfigFile', () => {
  it('accepts an empty configuration', () => {
    const config = validateConfigFile({}, LABEL);
    expect(config.rules).toBeUndefined();
    expect(config.severity).toBeUndefined();
  });

  it('accepts the documented example', () => {
    const config = validateConfigFile(
      {
        $schema: 'https://example.com/config.json',
        framework: 'auto',
        severity: 'warning',
        ignore: ['src/generated/**', 'dist/**', 'coverage/**'],
        ignoreRules: ['unused-script'],
        rules: {
          'unused-dependency': { enabled: true, severity: 'warning' },
          'missing-dependency': { enabled: true, severity: 'error' },
        },
      },
      LABEL,
    );

    expect(config.severity).toBe('warning');
    expect(config.ignore).toHaveLength(3);
    expect(config.ignoreRules).toEqual(['unused-script']);
  });

  it('accepts documented rule options', () => {
    const config = validateConfigFile(
      {
        rules: {
          'unused-dependency': { options: { ignore: ['pino-pretty', '@scope/*'] } },
          'oversized-dependency': { options: { thresholdBytes: 2_000_000 } },
        },
      },
      LABEL,
    );

    expect(config.rules?.['unused-dependency']?.options).toEqual({
      ignore: ['pino-pretty', '@scope/*'],
    });
  });

  it('rejects non-object configurations', () => {
    expectErrors([], 'must be a JSON object');
    expectErrors(null, 'must be a JSON object');
    expectErrors('{}', 'must be a JSON object');
  });

  it('rejects unknown top-level properties', () => {
    expectErrors({ ignoreRule: ['unused-script'] }, '"ignoreRule" is not a supported property');
    expectErrors({ rules: {}, extra: true }, '"extra" is not a supported property');
  });

  it('rejects invalid severity and framework values', () => {
    expectErrors({ severity: 'loud' }, '"severity" must be "info", "warning" or "error"');
    expectErrors({ framework: 'vue' }, '"framework" must be');
    expectErrors({ severity: 3 }, '"severity" must be');
  });

  it('rejects malformed ignore lists', () => {
    expectErrors({ ignore: 'src/generated' }, '"ignore" must be an array');
    expectErrors({ ignore: [42] }, '"ignore[0]" must be a string');
    expectErrors({ ignore: [''] }, '"ignore[0]" must not be empty');
    expectErrors({ ignore: ['/etc/**'] }, '"ignore[0]" is invalid');
    expectErrors({ ignore: ['../outside/**'] }, 'must not contain ".."');
    expectErrors({ ignore: ['src', 'src'] }, 'contains duplicate entries');
  });

  it('rejects unknown rule ids and lists valid ones', () => {
    const message = expectErrors(
      { ignoreRules: ['unused-scripts'] },
      'unknown rule "unused-scripts"',
    );
    expect(message).toContain('devguard rules');

    expectErrors({ rules: { 'no-such-rule': { enabled: true } } }, 'unknown rule "no-such-rule"');
  });

  it('rejects invalid rule settings', () => {
    expectErrors(
      { rules: { 'unused-script': { enable: true } } },
      'rules.unused-script.enable is not supported',
    );
    expectErrors(
      { rules: { 'unused-script': { enabled: 'yes' } } },
      'rules.unused-script.enabled must be true or false',
    );
    expectErrors(
      { rules: { 'unused-script': { severity: 'loud' } } },
      'rules.unused-script.severity must be',
    );
    expectErrors(
      { rules: { 'unused-script': { options: {} } } },
      'rule "unused-script" has no options',
    );
    expectErrors({ rules: { 'unused-script': true } }, 'must be an object');
  });

  it('rejects unknown or malformed rule options', () => {
    expectErrors(
      { rules: { 'unused-dependency': { options: { ignored: [] } } } },
      'rules.unused-dependency.options.ignored is not supported',
    );
    expectErrors(
      { rules: { 'unused-dependency': { options: { ignore: 'pino' } } } },
      'options.ignore must be an array',
    );
    expectErrors(
      { rules: { 'unused-dependency': { options: { ignore: [''] } } } },
      'options.ignore[0] must be a non-empty string',
    );
    expectErrors(
      { rules: { 'oversized-dependency': { options: { thresholdBytes: 0 } } } },
      'thresholdBytes must be an integer',
    );
    expectErrors(
      { rules: { 'oversized-dependency': { options: { thresholdBytes: 1.5 } } } },
      'thresholdBytes must be an integer',
    );
    expectErrors(
      { rules: { 'oversized-dependency': { options: { thresholdBytes: 'big' } } } },
      'thresholdBytes must be an integer',
    );
  });

  it('collects every problem in one message', () => {
    const message = expectErrors(
      { severity: 'loud', framework: 'vue', ignoreRules: ['nope'] },
      '"severity"',
      '"framework"',
      'unknown rule "nope"',
    );
    expect(message.split('\n  - ')).toHaveLength(4);
  });
});
