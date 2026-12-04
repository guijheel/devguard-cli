import type { RuleDefinition } from '../../core/types';
import { ruleDocsUrl } from '../docs';

export const strictDisabledRule: RuleDefinition = {
  id: 'typescript-strict-disabled',
  title: 'TypeScript strict mode disabled',
  description:
    'A tsconfig does not enable "strict", which disables null-safety, implicit-any detection and class-initialization checks.',
  severity: 'warning',
  category: 'typescript',
  recommendation: 'Set "strict": true in compilerOptions and fix the resulting errors.',
  docs: ruleDocsUrl('typescript-strict-disabled'),
  run(context) {
    for (const tsconfig of context.project.tsconfigs) {
      if (tsconfig.strict) continue;

      context.report({
        file: tsconfig.relativePath,
        line: 1,
        message: `"strict" is not enabled in ${tsconfig.relativePath}.`,
        details:
          'Inherited settings are resolved through "extends", so the flag is genuinely absent for this configuration.',
      });
    }
  },
};
