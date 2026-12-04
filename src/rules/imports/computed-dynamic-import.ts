import type { RuleDefinition } from '../../core/types';
import { ruleDocsUrl } from '../docs';

export const computedDynamicImportRule: RuleDefinition = {
  id: 'computed-dynamic-import',
  title: 'Computed dynamic import',
  description:
    'A dynamic import uses an expression instead of a string literal, so bundlers and static analyzers cannot include the target in the module graph.',
  severity: 'info',
  category: 'imports',
  recommendation:
    'Replace the computed import with explicit import("…") branches, or load the module through a documented plugin registry.',
  docs: ruleDocsUrl('computed-dynamic-import'),
  run(context) {
    for (const file of context.project.files) {
      if (file.kind === 'generated') continue;

      for (const record of file.imports) {
        if (record.kind !== 'dynamic-import' || record.literal) continue;

        context.report({
          file: file.relativePath,
          line: record.line,
          column: record.column,
          message:
            'Dynamic import uses a computed specifier; the target cannot be resolved at build time.',
          details:
            'Bundlers only follow string literal imports. Computed imports usually appear in plugin loaders, locale maps and runtime path resolution.',
        });
      }
    }
  },
};
