import type { RuleDefinition } from '../../core/types';
import { ruleDocsUrl } from '../docs';

const TYPESCRIPT_FILE = /\.(?:ts|tsx|mts|cts)$/i;

export const missingTsconfigRule: RuleDefinition = {
  id: 'typescript-missing-tsconfig',
  title: 'Missing tsconfig',
  description:
    'The root package contains TypeScript sources but has no tsconfig.json, so editors, tsc and bundlers have no shared compiler configuration.',
  severity: 'warning',
  category: 'typescript',
  recommendation:
    'Add a tsconfig.json with "strict": true and the module settings the project actually uses.',
  docs: ruleDocsUrl('typescript-missing-tsconfig'),
  run(context) {
    const rootPackage = context.project.packages.find((entry) => entry.isRoot);
    if (!rootPackage || rootPackage.tsconfig) return;

    const typescriptFiles = context.project.files.filter(
      (file) =>
        file.packageDirectory === rootPackage.directory &&
        file.kind !== 'generated' &&
        TYPESCRIPT_FILE.test(file.relativePath),
    );
    if (typescriptFiles.length === 0) return;

    const examples = typescriptFiles.slice(0, 3).map((file) => file.relativePath);

    context.report({
      file: 'package.json',
      message: `TypeScript sources are present (${typescriptFiles.length} files) but the project has no tsconfig.json.`,
      details: `Examples: ${examples.join(', ')}`,
    });
  },
};
