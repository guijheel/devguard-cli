import type { ProjectInfo } from '../../core/types';

export interface PackageUsage {
  /** Package names imported by files that belong to this package. */
  imports: Set<string>;
  /** Package names referenced through `/// <reference types="…" />` directives. */
  referenceTypes: Set<string>;
}

/**
 * Which packages are imported by which workspace package.
 *
 * Every scanned file contributes, including tests and generated files: a dependency used only by
 * tests is still used, and reporting it as unused would be a false positive.
 */
export function buildUsageIndex(project: ProjectInfo): Map<string, PackageUsage> {
  const index = new Map<string, PackageUsage>();

  const usageOf = (packageDirectory: string): PackageUsage => {
    let usage = index.get(packageDirectory);
    if (!usage) {
      usage = { imports: new Set(), referenceTypes: new Set() };
      index.set(packageDirectory, usage);
    }
    return usage;
  };

  for (const file of project.files) {
    const usage = usageOf(file.packageDirectory);

    for (const record of file.imports) {
      if (record.packageName) usage.imports.add(record.packageName);
    }
    for (const reference of file.referenceTypes) {
      usage.referenceTypes.add(reference);
    }
  }

  return index;
}

export function emptyUsage(): PackageUsage {
  return { imports: new Set(), referenceTypes: new Set() };
}

export function mergeUsage(usages: readonly PackageUsage[]): PackageUsage {
  const merged = emptyUsage();
  for (const usage of usages) {
    for (const name of usage.imports) merged.imports.add(name);
    for (const name of usage.referenceTypes) merged.referenceTypes.add(name);
  }
  return merged;
}

/** Config text plus every script command: the places a package can be referenced without imports. */
export function buildReferenceText(project: ProjectInfo): string {
  const parts: string[] = [];
  for (const config of project.configFiles) parts.push(config.text);
  for (const pkg of project.packages) {
    for (const command of Object.values(pkg.scripts)) parts.push(command);
  }
  return parts.join('\n');
}

/**
 * Names a dependency can be referenced by in configuration text.
 *
 * Plugin ecosystems refer to packages by shorthand: `eslint-plugin-react` is configured as
 * `react`, `@scope/eslint-plugin-react` as `@scope/react`, `@types/node` as `node`.
 */
export function dependencyReferenceTokens(name: string): string[] {
  const tokens = new Set<string>([name]);

  if (name.startsWith('@types/')) {
    tokens.add(name.slice('@types/'.length));
    return [...tokens];
  }

  for (const suffix of [
    'eslint-plugin',
    'eslint-config',
    'babel-plugin',
    'prettier-plugin',
    'postcss-plugin',
  ]) {
    addPluginTokens(name, suffix, tokens);
  }

  for (const prefix of ['@babel/', 'babel-', 'eslint-', 'prettier-', 'postcss-']) {
    if (name.startsWith(prefix) && name.length > prefix.length) {
      tokens.add(name.slice(prefix.length));
    }
  }

  return [...tokens];
}

function addPluginTokens(name: string, suffix: string, tokens: Set<string>): void {
  if (name.startsWith(`${suffix}-`) && name.length > suffix.length + 1) {
    tokens.add(name.slice(suffix.length + 1));
    return;
  }

  if (!name.startsWith('@')) return;

  const separator = name.indexOf('/');
  if (separator === -1) return;

  const scope = name.slice(0, separator);
  const rest = name.slice(separator + 1);

  if (rest === suffix) {
    tokens.add(scope);
    return;
  }

  if (rest.startsWith(`${suffix}-`) && rest.length > suffix.length + 1) {
    tokens.add(`${scope}/${rest.slice(suffix.length + 1)}`);
  }
}
