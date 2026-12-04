import type { Framework, ResolvedScanOptions, ScanOptions } from '../types';
import { isSeverity } from '../types';
import { DevGuardError } from '../../utils/errors';

export const DEFAULT_MAX_FILES = 20_000;
export const DEFAULT_MAX_FILE_SIZE_BYTES = 1_500_000;
export const DEFAULT_OVERSIZED_DEPENDENCY_BYTES = 5 * 1024 * 1024;

const FRAMEWORKS: readonly Framework[] = ['react', 'next', 'expo', 'node'];

export function isFramework(value: string): value is Framework {
  return (FRAMEWORKS as readonly string[]).includes(value);
}

export function resolveScanOptions(options: ScanOptions = {}): ResolvedScanOptions {
  if (options.framework !== undefined && !isFramework(options.framework)) {
    throw new DevGuardError(
      'INVALID_OPTION',
      `Unknown framework "${options.framework}". Expected one of: ${FRAMEWORKS.join(', ')}.`,
    );
  }

  if (options.minSeverity !== undefined && !isSeverity(options.minSeverity)) {
    throw new DevGuardError(
      'INVALID_OPTION',
      `Unknown severity "${options.minSeverity}". Expected one of: info, warning, error.`,
    );
  }

  return {
    cwd: options.cwd ?? process.cwd(),
    framework: options.framework ?? null,
    minSeverity: options.minSeverity ?? null,
    configPath: optionalString(options.configPath, 'configPath'),
    ignore: stringArray(options.ignore, 'ignore'),
    ignoreRules: stringArray(options.ignoreRules, 'ignoreRules'),
    maxFiles: positiveInteger(options.maxFiles, DEFAULT_MAX_FILES, 'maxFiles'),
    maxFileSizeBytes: positiveInteger(
      options.maxFileSizeBytes,
      DEFAULT_MAX_FILE_SIZE_BYTES,
      'maxFileSizeBytes',
    ),
    oversizedDependencyBytes: positiveInteger(
      options.oversizedDependencyBytes,
      DEFAULT_OVERSIZED_DEPENDENCY_BYTES,
      'oversizedDependencyBytes',
    ),
  };
}

function positiveInteger(value: number | undefined, fallback: number, name: string): number {
  if (value === undefined) return fallback;
  if (!Number.isFinite(value) || value <= 0) {
    throw new DevGuardError('INVALID_OPTION', `${name} must be a positive number.`);
  }
  return Math.floor(value);
}

function optionalString(value: string | undefined, name: string): string | null {
  if (value === undefined) return null;
  if (typeof value !== 'string' || value.trim() === '') {
    throw new DevGuardError('INVALID_OPTION', `${name} must be a non-empty string.`);
  }
  return value;
}

function stringArray(value: string[] | undefined, name: string): string[] {
  if (value === undefined) return [];
  if (!Array.isArray(value) || value.some((entry) => typeof entry !== 'string')) {
    throw new DevGuardError('INVALID_OPTION', `${name} must be an array of strings.`);
  }
  return [...value];
}
