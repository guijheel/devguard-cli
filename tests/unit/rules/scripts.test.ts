import { describe, expect, it } from 'vitest';
import { issuesOf, ruleIdsOf, scanFiles } from '../../helpers/scan';
import { manifest, projectFiles } from '../../helpers/project';

describe('unused-script', () => {
  it('reports a script that nothing references', async () => {
    const result = await scanFiles(
      projectFiles({
        scripts: { build: 'tsc -p tsconfig.json', 'deploy:docs': 'node scripts/deploy.mjs' },
        files: {
          'src/index.ts': 'export const value = 1;\n',
          'scripts/deploy.mjs': "console.log('deploy');\n",
        },
      }),
    );

    const issues = issuesOf(result, 'unused-script');
    expect(issues).toHaveLength(1);
    expect(issues[0]).toMatchObject({
      severity: 'info',
      file: 'package.json',
      packageName: 'deploy:docs',
    });
    expect(issues[0]?.details).toContain('node scripts/deploy.mjs');
  });

  it('accepts scripts referenced by CI workflows', async () => {
    const result = await scanFiles(
      projectFiles({
        scripts: { build: 'tsc -p tsconfig.json', 'deploy:docs': 'node scripts/deploy.mjs' },
        files: {
          'src/index.ts': 'export const value = 1;\n',
          '.github/workflows/release.yml': [
            'name: Release',
            'jobs:',
            '  release:',
            '    steps:',
            '      - run: npm run deploy:docs',
          ].join('\n'),
        },
      }),
    );

    expect(issuesOf(result, 'unused-script')).toEqual([]);
  });

  it('accepts scripts referenced by other scripts', async () => {
    const result = await scanFiles(
      projectFiles({
        scripts: {
          build: 'npm run deploy:docs',
          'deploy:docs': 'node scripts/deploy.mjs',
        },
        files: { 'src/index.ts': 'export const value = 1;\n' },
      }),
    );

    expect(issuesOf(result, 'unused-script')).toEqual([]);
  });

  it('accepts conventional lifecycle and entry-point scripts', async () => {
    const result = await scanFiles(
      projectFiles({
        scripts: {
          start: 'node .',
          test: 'vitest run',
          prestart: 'node prepare.js',
          lint: 'eslint .',
          typecheck: 'tsc --noEmit',
        },
        files: { 'src/index.ts': 'export const value = 1;\n' },
      }),
    );

    expect(issuesOf(result, 'unused-script')).toEqual([]);
  });

  it('accepts workspace scripts referenced from the root package', async () => {
    const result = await scanFiles({
      'package.json': manifest({
        name: 'monorepo-root',
        version: '1.0.0',
        private: true,
        description: 'Root package.',
        license: 'MIT',
        keywords: ['test'],
        repository: 'https://example.com/root.git',
        scripts: { deploy: 'pnpm -r deploy:prod' },
      }),
      'pnpm-workspace.yaml': "packages:\n  - 'packages/*'\n",
      'packages/app/package.json': manifest({
        name: '@fixture/app',
        version: '1.0.0',
        scripts: { 'deploy:prod': 'node deploy.mjs' },
      }),
      'packages/app/src/index.ts': 'export const value = 1;\n',
    });

    const reported = issuesOf(result, 'unused-script').map((issue) => issue.packageName);
    expect(reported).not.toContain('deploy:prod');
    expect(ruleIdsOf(result)).toContain('unused-script');
  });
});
