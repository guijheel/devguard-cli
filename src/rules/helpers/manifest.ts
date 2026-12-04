import type { AnalyzedPackage } from '../../core/types';

/** Path of a workspace package's `package.json`, relative to the project root. */
export function manifestRelativePath(packageEntry: AnalyzedPackage): string {
  return packageEntry.relativeDirectory === '.'
    ? 'package.json'
    : `${packageEntry.relativeDirectory}/package.json`;
}

export function packageLabel(packageEntry: AnalyzedPackage): string {
  return packageEntry.relativeDirectory === '.'
    ? 'the root package'
    : `workspace package "${packageEntry.relativeDirectory}"`;
}
