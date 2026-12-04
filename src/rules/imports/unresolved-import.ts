import type { FileKind, ImportTarget, RuleDefinition } from '../../core/types';
import { formatLocation } from '../../utils/paths';
import { ruleDocsUrl } from '../docs';

interface UnresolvedLocation {
  file: string;
  line: number;
  column: number;
  kind: FileKind;
}

interface UnresolvedGroup {
  specifier: string;
  target: ImportTarget;
  locations: UnresolvedLocation[];
}

const MAX_REPORTED_LOCATIONS = 5;

export const unresolvedImportRule: RuleDefinition = {
  id: 'unresolved-import',
  title: 'Unresolved import',
  description:
    'A relative, absolute or aliased import does not point at any file in the project, which breaks builds and editors.',
  severity: 'error',
  category: 'imports',
  recommendation:
    'Fix the path, or create the missing file (or generated file) at the expected location.',
  docs: ruleDocsUrl('unresolved-import'),
  run(context) {
    const groups = new Map<string, UnresolvedGroup>();

    for (const file of context.project.files) {
      if (file.kind === 'generated') continue;

      for (const record of file.imports) {
        if (!record.literal || record.specifier === null) continue;
        if (
          record.target !== 'relative' &&
          record.target !== 'absolute' &&
          record.target !== 'alias'
        ) {
          continue;
        }
        if (record.resolved) continue;

        const key = `${record.target}\u0000${record.specifier}`;
        let group = groups.get(key);
        if (!group) {
          group = { specifier: record.specifier, target: record.target, locations: [] };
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
      const first = group.locations[0];
      if (!first) continue;

      const onlyTooling = group.locations.every(
        (location) => location.kind === 'config' || location.kind === 'test',
      );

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
        message:
          group.locations.length === 1
            ? `"${group.specifier}" cannot be resolved to a file.`
            : `"${group.specifier}" cannot be resolved to a file (${group.locations.length} imports).`,
        details: `Imported from:\n${locations.map((location) => `  - ${location}`).join('\n')}`,
      });
    }
  },
};
