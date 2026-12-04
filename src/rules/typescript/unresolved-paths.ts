import type { RuleDefinition } from '../../core/types';
import { ruleDocsUrl } from '../docs';

/**
 * Aliases that point at build output are created during a build: reporting them as broken would be
 * a false positive in every repository that ships generated declarations.
 */
const GENERATED_TARGET = /(^|\/)(?:dist|build|out|generated|\.next|coverage|node_modules)\//;

export const unresolvedPathsRule: RuleDefinition = {
  id: 'typescript-unresolved-paths',
  title: 'Unresolved TypeScript path alias',
  description:
    'A tsconfig "paths" alias points to a file or directory that does not exist and is not produced by a build.',
  severity: 'warning',
  category: 'typescript',
  recommendation:
    'Fix the alias target, or remove the mapping if nothing imports through it anymore.',
  docs: ruleDocsUrl('typescript-unresolved-paths'),
  run(context) {
    for (const tsconfig of context.project.tsconfigs) {
      for (const mapping of tsconfig.pathMappings) {
        if (mapping.resolvedTargets.some((target) => target.exists)) continue;
        if (mapping.targets.every((target) => GENERATED_TARGET.test(target))) continue;

        context.report({
          file: tsconfig.relativePath,
          message: `Path alias "${mapping.alias}" points to a location that does not exist.`,
          details: mapping.targets.map((target) => `${mapping.alias} → ${target}`).join('\n'),
        });
      }
    }
  },
};
