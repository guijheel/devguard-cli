import type { FileKind, RuleDefinition } from '../../core/types';
import { formatLocation } from '../../utils/paths';
import { ruleDocsUrl } from '../docs';
import { manifestRelativePath } from '../helpers/manifest';

interface MissingLocation {
  file: string;
  line: number;
  column: number;
  kind: FileKind;
}

interface MissingGroup {
  packageName: string;
  packageDirectory: string;
  locations: MissingLocation[];
}

const MAX_REPORTED_LOCATIONS = 5;

export const missingDependencyRule: RuleDefinition = {
  id: 'missing-dependency',
  title: 'Missing dependency',
  description:
    'A package is imported by project code but is not declared in the package.json of the package that owns the file.',
  severity: 'error',
  category: 'dependencies',
  recommendation:
    'Declare the package in package.json with your package manager, or remove the import.',
  docs: ruleDocsUrl('missing-dependency'),
  run(context) {
    const { project } = context;

    const declaredByPackage = new Map<string, Set<string>>();
    for (const packageEntry of project.packages) {
      declaredByPackage.set(
        packageEntry.directory,
        new Set(packageEntry.dependencies.map((declaration) => declaration.name)),
      );
    }
    const rootDeclared = declaredByPackage.get(project.root) ?? new Set<string>();
    const packageByDirectory = new Map(project.packages.map((entry) => [entry.directory, entry]));

    const groups = new Map<string, MissingGroup>();

    for (const file of project.files) {
      if (file.kind === 'generated') continue;

      for (const record of file.imports) {
        if (record.target !== 'bare' || !record.packageName) continue;

        const declared = declaredByPackage.get(file.packageDirectory) ?? rootDeclared;
        if (declared.has(record.packageName)) continue;

        // Hoisted workspace dependencies are declared at the root.
        if (project.isMonorepo && rootDeclared.has(record.packageName)) continue;

        const key = `${file.packageDirectory}\u0000${record.packageName}`;
        let group = groups.get(key);
        if (!group) {
          group = {
            packageName: record.packageName,
            packageDirectory: file.packageDirectory,
            locations: [],
          };
          groups.set(key, group);
        }
        group.locations.push({
          file: file.relativePath,
          line: record.line,
          column: record.column,
          kind: file.kind,
        });
      }
    }

    for (const group of groups.values()) {
      const packageEntry = packageByDirectory.get(group.packageDirectory);
      const manifestFile = packageEntry ? manifestRelativePath(packageEntry) : 'package.json';

      const onlyTooling = group.locations.every(
        (location) => location.kind === 'test' || location.kind === 'config',
      );
      const targetSection = onlyTooling ? 'devDependencies' : 'dependencies';

      const first = group.locations[0];
      if (!first) continue;

      const shown = group.locations.slice(0, MAX_REPORTED_LOCATIONS);
      const hidden = group.locations.length - shown.length;
      const locations = shown.map((location) =>
        formatLocation(location.file, location.line, location.column),
      );
      if (hidden > 0) locations.push(`… and ${hidden} more`);

      context.report({
        severity: onlyTooling ? 'warning' : 'error',
        file: first.file,
        line: first.line,
        column: first.column,
        packageName: group.packageName,
        message:
          group.locations.length === 1
            ? `"${group.packageName}" is imported but is not declared in ${manifestFile}.`
            : `"${group.packageName}" is imported in ${group.locations.length} places but is not declared in ${manifestFile}.`,
        details: `Imported from:\n${locations.map((location) => `  - ${location}`).join('\n')}`,
        recommendation: `Add "${group.packageName}" to "${targetSection}" in ${manifestFile}, or remove the import.`,
      });
    }
  },
};
