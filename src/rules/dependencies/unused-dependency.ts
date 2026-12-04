import type { Framework, ProjectInfo, RuleDefinition } from '../../core/types';
import { hasInstalledBinary } from '../../analyzers/dependencies/installed';
import { containsToken } from '../../utils/text';
import { ruleDocsUrl } from '../docs';
import { manifestRelativePath } from '../helpers/manifest';
import {
  buildReferenceText,
  buildUsageIndex,
  dependencyReferenceTokens,
  emptyUsage,
  mergeUsage,
  type PackageUsage,
} from '../helpers/usage';

/**
 * Packages a framework requires even when nothing imports them directly: Next.js and Expo compile
 * React for the application, so `react` can be absent from the source while still being required.
 */
const FRAMEWORK_REQUIRED: Record<Framework, readonly string[]> = {
  next: ['next', 'react', 'react-dom'],
  expo: ['expo', 'react', 'react-native', 'react-dom'],
  react: ['react', 'react-dom', 'react-native'],
  node: [],
};

/**
 * Plugins that a CLI flag loads by name, without any import.
 *
 * Each entry needs two things: the package, and the evidence in scripts or configuration. Without
 * the flag, the plugin is still reported, so this is a narrow exception rather than a carve-out.
 */
const AUTO_LOADED_PLUGINS: ReadonlyArray<{ package: RegExp; evidence: RegExp }> = [
  { package: /^@vitest\/coverage-/, evidence: /--coverage\b/ },
  { package: /^@vitest\/ui$/, evidence: /--ui\b/ },
];

export const unusedDependencyRule: RuleDefinition = {
  id: 'unused-dependency',
  title: 'Unused dependency',
  description:
    'A package is declared in package.json but is never imported and is not referenced by any script, configuration file or CI workflow.',
  severity: 'warning',
  category: 'dependencies',
  recommendation:
    'Confirm the package is not used through reflection or by a tool, then remove it with your package manager.',
  docs: ruleDocsUrl('unused-dependency'),
  run(context) {
    const { project } = context;

    // A truncated scan cannot establish that a package is unused, so the rule stays silent.
    if (project.truncated) return;

    // Files excluded by ignore patterns were never read, so a dependency used only there would
    // be reported incorrectly. Rather than guess, the rule stays silent (the report explains why).
    if (project.ignoredSourceCount > 0) return;

    const ignoredPackages = readIgnoredPackages(context.ruleOptions);

    const usageByPackage = buildUsageIndex(project);
    const referenceText = buildReferenceText(project);
    const rootUsage = mergeUsage([...usageByPackage.values()]);

    for (const packageEntry of project.packages) {
      const ownUsage = usageByPackage.get(packageEntry.directory) ?? emptyUsage();
      const usage =
        packageEntry.isRoot && project.isMonorepo ? mergeUsage([ownUsage, rootUsage]) : ownUsage;

      for (const declaration of packageEntry.dependencies) {
        // Peer dependencies describe the consumer's environment; optional dependencies are
        // platform- or feature-specific. Neither can be judged as unused here.
        if (declaration.section === 'peerDependencies') continue;
        if (declaration.section === 'optionalDependencies') continue;
        if (declaration.range.startsWith('workspace:')) continue;
        if (ignoredPackages.some((pattern) => matchesPackagePattern(pattern, declaration.name))) {
          continue;
        }

        if (isUsed(project, packageEntry.directory, declaration.name, usage, referenceText)) {
          continue;
        }

        context.report({
          file: manifestRelativePath(packageEntry),
          packageName: declaration.name,
          message: `"${declaration.name}" is declared in ${declaration.section} but is never imported or referenced by scripts, configuration or CI.`,
          details: `Declared range: ${declaration.range}. Scanned ${project.files.length} source files.`,
        });
      }
    }
  },
};

function readIgnoredPackages(ruleOptions: Record<string, unknown>): string[] {
  const value = ruleOptions.ignore;
  return Array.isArray(value)
    ? value.filter((entry): entry is string => typeof entry === 'string')
    : [];
}

/** Supports exact package names and a trailing `/*` wildcard for a scope. */
function matchesPackagePattern(pattern: string, name: string): boolean {
  if (pattern === name) return true;
  if (!pattern.endsWith('/*')) return false;

  const prefix = pattern.slice(0, -1);
  return name.startsWith(prefix) && !name.slice(prefix.length).includes('/');
}

function isUsed(
  project: ProjectInfo,
  packageDirectory: string,
  name: string,
  usage: PackageUsage,
  referenceText: string,
): boolean {
  if (project.frameworks.some((framework) => FRAMEWORK_REQUIRED[framework].includes(name))) {
    return true;
  }

  if (
    AUTO_LOADED_PLUGINS.some(
      (plugin) => plugin.package.test(name) && plugin.evidence.test(referenceText),
    )
  ) {
    return true;
  }

  // `typescript` is the compiler itself: a project with a tsconfig uses it without importing it.
  if (name === 'typescript' && project.tsconfigs.length > 0) return true;

  if (name.startsWith('@types/')) {
    if (isTypePackageUsed(project, name, usage)) return true;
  }

  if (usage.imports.has(name) || usage.referenceTypes.has(name)) return true;

  for (const token of dependencyReferenceTokens(name)) {
    if (containsToken(referenceText, token)) return true;
  }

  return hasInstalledBinary(project.root, packageDirectory, name);
}

/**
 * `@types/foo` is used when `foo` is imported, when a tsconfig lists it in `types`, or when a
 * tsconfig omits `types` (TypeScript then includes every `@types` package automatically).
 */
function isTypePackageUsed(project: ProjectInfo, name: string, usage: PackageUsage): boolean {
  const target = name.slice('@types/'.length);

  if (usage.imports.has(target) || usage.imports.has(name)) return true;
  if (usage.referenceTypes.has(name)) return true;

  if (project.tsconfigs.some((tsconfig) => tsconfig.types === null)) return true;

  return project.tsconfigs.some((tsconfig) => tsconfig.types?.includes(target) === true);
}
