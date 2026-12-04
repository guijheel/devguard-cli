import path from 'node:path';
import type { RuleDefinition } from '../../core/types';
import {
  findInstalledPackageDirectory,
  hasInstalledBinary,
  measureDirectorySize,
} from '../../analyzers/dependencies/installed';
import { humanBytes } from '../../utils/paths';
import { ruleDocsUrl } from '../docs';
import { manifestRelativePath } from '../helpers/manifest';

export const oversizedDependencyRule: RuleDefinition = {
  id: 'oversized-dependency',
  title: 'Oversized dependency',
  description:
    'An installed dependency occupies more disk space than the configured threshold, which slows installs, CI and cold starts.',
  severity: 'info',
  category: 'dependencies',
  recommendation:
    'Check whether the package is needed in full; prefer a lighter alternative or import a narrower entry point.',
  docs: ruleDocsUrl('oversized-dependency'),
  run(context) {
    const { project, options } = context;

    // Without installed packages there is nothing to measure; DevGuard does not guess sizes.
    if (!project.nodeModules) return;

    const threshold = readThreshold(
      context.ruleOptions.thresholdBytes,
      options.oversizedDependencyBytes,
    );

    const sizes = new Map<string, number | null>();
    const reportedDirectories = new Set<string>();

    for (const packageEntry of project.packages) {
      for (const declaration of packageEntry.dependencies) {
        if (declaration.section === 'peerDependencies') continue;
        if (declaration.range.startsWith('workspace:')) continue;

        // Packages that ship a binary are command-line tools: their size never reaches the
        // application bundle, so reporting it would be noise in every TypeScript project.
        if (hasInstalledBinary(project.root, packageEntry.directory, declaration.name)) continue;

        const directory = findInstalledPackageDirectory(
          project.root,
          packageEntry.directory,
          declaration.name,
        );
        if (!directory) continue;
        if (reportedDirectories.has(directory)) continue;

        let size = sizes.get(directory);
        if (size === undefined) {
          size = measureDirectorySize(directory);
          sizes.set(directory, size);
        }
        if (size === null || size <= threshold) continue;

        reportedDirectories.add(directory);

        context.report({
          file: manifestRelativePath(packageEntry),
          packageName: declaration.name,
          message: `${declaration.name} occupies ${humanBytes(size)} on disk, above the ${humanBytes(threshold)} threshold.`,
          details: `Installed at ${path.relative(project.root, directory).split(path.sep).join('/')}.`,
        });
      }
    }
  },
};

/** The rule option wins over the programmatic scan option; both default to 5 MiB. */
function readThreshold(optionValue: unknown, fallback: number): number {
  return typeof optionValue === 'number' && Number.isFinite(optionValue) && optionValue > 0
    ? optionValue
    : fallback;
}
