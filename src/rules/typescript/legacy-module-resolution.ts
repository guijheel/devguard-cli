import type { RuleDefinition } from '../../core/types';
import { ruleDocsUrl } from '../docs';

const LEGACY_RESOLUTIONS: ReadonlySet<string> = new Set(['node10', 'classic']);

function isModernModule(moduleName: string): boolean {
  if (moduleName === 'nodenext' || moduleName === 'node16' || moduleName === 'preserve') {
    return true;
  }
  // ES2015 … ES2022, ESNext and ES6 emit ESM, which `node10` resolution cannot follow.
  return /^es(?:6|20\d\d|next)$/.test(moduleName);
}

export const legacyModuleResolutionRule: RuleDefinition = {
  id: 'typescript-legacy-module-resolution',
  title: 'Legacy module resolution with modern modules',
  description:
    'A tsconfig pairs a modern "module" setting with the legacy "node10" or "classic" module resolution, which ignores package exports and ESM imports.',
  severity: 'warning',
  category: 'typescript',
  recommendation:
    'Use "moduleResolution": "nodenext" (or "bundler" for bundled applications) to match the module setting.',
  docs: ruleDocsUrl('typescript-legacy-module-resolution'),
  run(context) {
    for (const tsconfig of context.project.tsconfigs) {
      const moduleName = tsconfig.moduleName?.toLowerCase();
      const resolution = tsconfig.moduleResolutionName;
      if (!moduleName || !resolution) continue;
      if (!isModernModule(moduleName) || !LEGACY_RESOLUTIONS.has(resolution)) continue;

      context.report({
        file: tsconfig.relativePath,
        message: `"module" is "${tsconfig.moduleName}" while "moduleResolution" is "${tsconfig.moduleResolutionName}".`,
        details:
          'Node10 and Classic resolution cannot follow package "exports" or extensionless ESM imports, so imports can resolve in the editor but fail at runtime.',
      });
    }
  },
};
