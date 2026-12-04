import type { DependencyDeclaration, RuleDefinition } from '../../core/types';
import { ruleDocsUrl } from '../docs';
import { manifestRelativePath } from '../helpers/manifest';

export const duplicateDependencyRule: RuleDefinition = {
  id: 'duplicate-dependency',
  title: 'Potentially duplicated dependency',
  description:
    'A package is declared twice inside one manifest, or the same package is declared with different version ranges across workspace packages.',
  severity: 'warning',
  category: 'dependencies',
  recommendation:
    'Keep one declaration per package and align ranges across the workspace so the package manager can install a single copy.',
  docs: ruleDocsUrl('duplicate-dependency'),
  run(context) {
    const { project } = context;

    for (const packageEntry of project.packages) {
      const byName = new Map<string, DependencyDeclaration[]>();
      for (const declaration of packageEntry.dependencies) {
        const existing = byName.get(declaration.name) ?? [];
        existing.push(declaration);
        byName.set(declaration.name, existing);
      }

      for (const [name, declarations] of byName) {
        const sections = new Set(declarations.map((declaration) => declaration.section));
        if (!sections.has('dependencies') || !sections.has('devDependencies')) continue;
        if (declarations.some((declaration) => declaration.range.startsWith('workspace:')))
          continue;

        context.report({
          file: manifestRelativePath(packageEntry),
          packageName: name,
          message: `"${name}" is declared in both "dependencies" and "devDependencies".`,
          details: declarations
            .map((declaration) => `${declaration.section}: ${declaration.range}`)
            .join('\n'),
        });
      }
    }

    if (!project.isMonorepo) return;

    const rangesByName = new Map<string, Map<string, string[]>>();

    for (const packageEntry of project.packages) {
      for (const declaration of packageEntry.dependencies) {
        if (declaration.section === 'peerDependencies') continue;
        if (declaration.section === 'optionalDependencies') continue;
        if (declaration.range.startsWith('workspace:')) continue;

        const ranges = rangesByName.get(declaration.name) ?? new Map<string, string[]>();
        const manifests = ranges.get(declaration.range) ?? [];
        manifests.push(manifestRelativePath(packageEntry));
        ranges.set(declaration.range, manifests);
        rangesByName.set(declaration.name, ranges);
      }
    }

    for (const [name, ranges] of rangesByName) {
      if (ranges.size < 2) continue;

      const details = [...ranges.entries()]
        .map(([range, manifests]) => `${range} — ${[...new Set(manifests)].join(', ')}`)
        .join('\n');

      context.report({
        file: 'package.json',
        packageName: name,
        message: `"${name}" is declared with ${ranges.size} different version ranges across the workspace.`,
        details,
        recommendation: `Align "${name}" on a single range, or use the workspace protocol, so only one copy is installed.`,
      });
    }
  },
};
