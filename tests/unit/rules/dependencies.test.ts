import { describe, expect, it } from 'vitest';
import { issuesOf, ruleIdsOf, scanFiles } from '../../helpers/scan';
import { manifest, projectFiles } from '../../helpers/project';

describe('unused-dependency', () => {
  it('reports a dependency that is never imported or referenced', async () => {
    const result = await scanFiles(
      projectFiles({
        dependencies: { lodash: '^4.17.21', zod: '^3.23.8' },
        files: {
          'src/index.ts': "import { z } from 'zod';\nexport const schema = z.object({});\n",
        },
      }),
    );

    const unused = issuesOf(result, 'unused-dependency');
    expect(unused.map((issue) => issue.packageName)).toEqual(['lodash']);
    expect(unused[0]?.severity).toBe('warning');
    expect(unused[0]?.file).toBe('package.json');
    expect(unused[0]?.message).toContain('lodash');
    expect(unused[0]?.docs).toContain('#unused-dependency');
  });

  it('counts imports from test and generated files as usage', async () => {
    const result = await scanFiles(
      projectFiles({
        dependencies: { zod: '^3.23.8' },
        devDependencies: { vitest: '^2.1.0' },
        files: {
          'src/index.test.ts': "import { it } from 'vitest';\nit('works', () => {});\n",
          'src/generated/model.ts':
            "import { z } from 'zod';\nexport const model = z.object({});\n",
        },
      }),
    );

    expect(ruleIdsOf(result)).not.toContain('unused-dependency');
  });

  it('recognises eslint plugin shorthands in configuration files', async () => {
    const result = await scanFiles(
      projectFiles({
        devDependencies: { 'eslint-plugin-react': '^7.34.0' },
        files: {
          '.eslintrc.json': '{ "extends": ["plugin:react/recommended"] }\n',
          'src/index.ts': 'export const value = 1;\n',
        },
      }),
    );

    expect(ruleIdsOf(result)).not.toContain('unused-dependency');
  });

  it('treats @types packages as used when TypeScript includes them automatically', async () => {
    const result = await scanFiles(
      projectFiles({
        devDependencies: { '@types/node': '^22.7.0' },
        files: { 'src/index.ts': 'export const value = 1;\n' },
      }),
    );

    expect(ruleIdsOf(result)).not.toContain('unused-dependency');
  });

  it('reports @types packages that an explicit types list does not include', async () => {
    const result = await scanFiles(
      projectFiles({
        devDependencies: { '@types/left-pad': '^1.3.0', '@types/node': '^22.7.0' },
        tsconfig: { types: ['node'] },
        files: { 'src/index.ts': 'export const value = 1;\n' },
      }),
    );

    expect(issuesOf(result, 'unused-dependency').map((issue) => issue.packageName)).toEqual([
      '@types/left-pad',
    ]);
  });

  it('does not report packages a framework requires', async () => {
    const result = await scanFiles(
      projectFiles({
        dependencies: { next: '^14.2.0', react: '^18.3.0', 'react-dom': '^18.3.0' },
        files: { 'src/index.ts': 'export const value = 1;\n' },
      }),
    );

    expect(ruleIdsOf(result)).not.toContain('unused-dependency');
  });

  it('skips peer and optional dependencies', async () => {
    const result = await scanFiles(
      projectFiles({
        peerDependencies: { react: '^18.3.0' },
        optionalDependencies: { sharp: '^0.33.0' },
        files: { 'src/index.ts': 'export const value = 1;\n' },
      }),
    );

    expect(ruleIdsOf(result)).not.toContain('unused-dependency');
  });

  it('accepts an auto-loaded coverage plugin when its flag is used', async () => {
    const result = await scanFiles(
      projectFiles({
        devDependencies: { '@vitest/coverage-v8': '^2.1.0', vitest: '^2.1.0' },
        scripts: { build: 'tsc -p tsconfig.json', 'test:coverage': 'vitest run --coverage' },
        files: { 'src/index.ts': 'export const value = 1;\n' },
      }),
    );

    expect(ruleIdsOf(result)).not.toContain('unused-dependency');
  });

  it('reports an auto-loaded plugin when its flag is absent', async () => {
    const result = await scanFiles(
      projectFiles({
        devDependencies: { '@vitest/coverage-v8': '^2.1.0', vitest: '^2.1.0' },
        scripts: { build: 'tsc -p tsconfig.json', test: 'vitest run' },
        files: { 'src/index.ts': 'export const value = 1;\n' },
      }),
    );

    expect(issuesOf(result, 'unused-dependency').map((issue) => issue.packageName)).toEqual([
      '@vitest/coverage-v8',
    ]);
  });

  it('does not report typescript when the project has a tsconfig', async () => {
    const result = await scanFiles(
      projectFiles({
        devDependencies: { typescript: '^5.6.0' },
        files: { 'src/index.ts': 'export const value = 1;\n' },
      }),
    );

    expect(ruleIdsOf(result)).not.toContain('unused-dependency');
  });

  it('stays silent when the scan was truncated', async () => {
    const result = await scanFiles(
      projectFiles({
        dependencies: { lodash: '^4.17.21' },
        files: {
          'src/a.ts': 'export const a = 1;\n',
          'src/b.ts': 'export const b = 2;\n',
        },
      }),
      { maxFiles: 1 },
    );

    expect(result.project.truncated).toBe(true);
    expect(issuesOf(result, 'unused-dependency')).toEqual([]);
  });

  it('counts hoisted root dependencies as used by workspace packages', async () => {
    const result = await scanFiles({
      'package.json': manifest({
        name: 'monorepo-root',
        version: '1.0.0',
        private: true,
        description: 'Root package.',
        license: 'MIT',
        keywords: ['test'],
        repository: 'https://example.com/root.git',
        scripts: { build: 'pnpm -r build' },
        dependencies: { lodash: '^4.17.21' },
      }),
      'pnpm-workspace.yaml': "packages:\n  - 'packages/*'\n",
      'packages/app/package.json': manifest({ name: '@fixture/app', version: '1.0.0' }),
      'packages/app/src/index.ts':
        "import isEqual from 'lodash/isEqual';\nexport const same = isEqual({}, {});\n",
    });

    expect(result.project.isMonorepo).toBe(true);
    expect(ruleIdsOf(result)).not.toContain('unused-dependency');
    expect(ruleIdsOf(result)).not.toContain('missing-dependency');
  });
});

describe('missing-dependency', () => {
  it('reports an undeclared import with its location', async () => {
    const result = await scanFiles(
      projectFiles({
        files: { 'src/index.ts': "import axios from 'axios';\nexport default axios;\n" },
      }),
    );

    const missing = issuesOf(result, 'missing-dependency');
    expect(missing).toHaveLength(1);
    expect(missing[0]).toMatchObject({
      severity: 'error',
      file: 'src/index.ts',
      line: 1,
      column: 1,
      packageName: 'axios',
    });
    expect(missing[0]?.message).toContain('axios');
    expect(missing[0]?.recommendation).toContain('dependencies');
  });

  it('accepts declared packages, subpaths and Node.js builtins', async () => {
    const result = await scanFiles(
      projectFiles({
        dependencies: { lodash: '^4.17.21' },
        files: {
          'src/index.ts': [
            "import isEqual from 'lodash/isEqual';",
            "import { readFile } from 'node:fs/promises';",
            "import path from 'path';",
            'export const value = [isEqual, readFile, path];',
          ].join('\n'),
        },
      }),
    );

    expect(issuesOf(result, 'missing-dependency')).toEqual([]);
  });

  it('lowers the severity for imports that only tests use', async () => {
    const result = await scanFiles(
      projectFiles({
        files: {
          'src/app.test.ts': "import { describe } from 'vitest';\ndescribe('x', () => {});\n",
        },
      }),
    );

    const missing = issuesOf(result, 'missing-dependency');
    expect(missing).toHaveLength(1);
    expect(missing[0]?.severity).toBe('warning');
    expect(missing[0]?.recommendation).toContain('devDependencies');
  });

  it('ignores imports of workspace packages', async () => {
    const result = await scanFiles({
      'package.json': manifest({
        name: 'monorepo-root',
        version: '1.0.0',
        private: true,
        description: 'Root package.',
        license: 'MIT',
        keywords: ['test'],
        repository: 'https://example.com/root.git',
        scripts: { build: 'pnpm -r build' },
      }),
      'pnpm-workspace.yaml': "packages:\n  - 'packages/*'\n",
      'packages/app/package.json': manifest({ name: '@fixture/app', version: '1.0.0' }),
      'packages/app/src/index.ts':
        "import { shared } from '@fixture/utils';\nexport const value = shared;\n",
      'packages/utils/package.json': manifest({ name: '@fixture/utils', version: '1.0.0' }),
      'packages/utils/src/index.ts': 'export const shared = 1;\n',
    });

    expect(issuesOf(result, 'missing-dependency')).toEqual([]);
  });

  it('accepts dependencies declared at the workspace root', async () => {
    const result = await scanFiles({
      'package.json': manifest({
        name: 'monorepo-root',
        version: '1.0.0',
        private: true,
        description: 'Root package.',
        license: 'MIT',
        keywords: ['test'],
        repository: 'https://example.com/root.git',
        scripts: { build: 'pnpm -r build' },
        dependencies: { zod: '^3.23.8' },
      }),
      'pnpm-workspace.yaml': "packages:\n  - 'packages/*'\n",
      'packages/app/package.json': manifest({ name: '@fixture/app', version: '1.0.0' }),
      'packages/app/src/index.ts':
        "import { z } from 'zod';\nexport const schema = z.object({});\n",
    });

    expect(issuesOf(result, 'missing-dependency')).toEqual([]);
  });

  it('groups repeated imports of the same undeclared package', async () => {
    const result = await scanFiles(
      projectFiles({
        files: {
          'src/a.ts': "import axios from 'axios';\nexport default axios;\n",
          'src/b.ts': "import axios from 'axios';\nexport const client = axios;\n",
        },
      }),
    );

    const missing = issuesOf(result, 'missing-dependency');
    expect(missing).toHaveLength(1);
    expect(missing[0]?.message).toContain('2 places');
    expect(missing[0]?.details).toContain('src/a.ts:1:1');
    expect(missing[0]?.details).toContain('src/b.ts:1:1');
  });
});

describe('duplicate-dependency', () => {
  it('reports a package declared in both dependencies and devDependencies', async () => {
    const result = await scanFiles(
      projectFiles({
        dependencies: { lodash: '^4.17.21' },
        devDependencies: { lodash: '^4.17.21' },
        files: {
          'src/index.ts': "import isEqual from 'lodash/isEqual';\nexport default isEqual;\n",
        },
      }),
    );

    const duplicates = issuesOf(result, 'duplicate-dependency');
    expect(duplicates).toHaveLength(1);
    expect(duplicates[0]?.file).toBe('package.json');
    expect(duplicates[0]?.message).toContain('both');
  });

  it('does not report the common peer plus dev dependency pattern', async () => {
    const result = await scanFiles(
      projectFiles({
        peerDependencies: { react: '^18.3.0' },
        devDependencies: { react: '^18.3.0' },
        files: { 'src/index.ts': 'export const value = 1;\n' },
      }),
    );

    expect(issuesOf(result, 'duplicate-dependency')).toEqual([]);
  });

  it('reports version drift across workspace packages', async () => {
    const result = await scanFiles({
      'package.json': manifest({
        name: 'monorepo-root',
        version: '1.0.0',
        private: true,
        description: 'Root package.',
        license: 'MIT',
        keywords: ['test'],
        repository: 'https://example.com/root.git',
        scripts: { build: 'pnpm -r build' },
      }),
      'pnpm-workspace.yaml': "packages:\n  - 'packages/*'\n",
      'packages/a/package.json': manifest({
        name: '@fixture/a',
        version: '1.0.0',
        dependencies: { lodash: '^4.17.21' },
      }),
      'packages/a/src/index.ts': 'export const value = 1;\n',
      'packages/b/package.json': manifest({
        name: '@fixture/b',
        version: '1.0.0',
        dependencies: { lodash: '^4.17.20' },
      }),
      'packages/b/src/index.ts': 'export const value = 2;\n',
    });

    const duplicates = issuesOf(result, 'duplicate-dependency');
    expect(duplicates).toHaveLength(1);
    expect(duplicates[0]?.message).toContain('different version ranges');
    expect(duplicates[0]?.details).toContain('^4.17.21');
    expect(duplicates[0]?.details).toContain('^4.17.20');
  });

  it('does not report aligned workspace ranges', async () => {
    const result = await scanFiles({
      'package.json': manifest({
        name: 'monorepo-root',
        version: '1.0.0',
        private: true,
        description: 'Root package.',
        license: 'MIT',
        keywords: ['test'],
        repository: 'https://example.com/root.git',
        scripts: { build: 'pnpm -r build' },
      }),
      'pnpm-workspace.yaml': "packages:\n  - 'packages/*'\n",
      'packages/a/package.json': manifest({
        name: '@fixture/a',
        version: '1.0.0',
        dependencies: { lodash: '^4.17.21' },
      }),
      'packages/a/src/index.ts': 'export const value = 1;\n',
      'packages/b/package.json': manifest({
        name: '@fixture/b',
        version: '1.0.0',
        dependencies: { lodash: '^4.17.21' },
      }),
      'packages/b/src/index.ts': 'export const value = 2;\n',
    });

    expect(issuesOf(result, 'duplicate-dependency')).toEqual([]);
  });
});

describe('oversized-dependency', () => {
  it('reports an installed package above the threshold', async () => {
    const result = await scanFiles(
      projectFiles({
        dependencies: { 'fat-package': '1.0.0' },
        files: {
          'src/index.ts': "import 'fat-package';\nexport const value = 1;\n",
          'node_modules/fat-package/package.json': manifest({
            name: 'fat-package',
            version: '1.0.0',
          }),
          'node_modules/fat-package/index.js': `// ${'x'.repeat(4096)}\n`,
        },
      }),
      { oversizedDependencyBytes: 1024 },
    );

    const oversized = issuesOf(result, 'oversized-dependency');
    expect(oversized).toHaveLength(1);
    expect(oversized[0]?.severity).toBe('info');
    expect(oversized[0]?.packageName).toBe('fat-package');
    expect(oversized[0]?.message).toContain('KB');
  });

  it('does not report packages below the threshold', async () => {
    const result = await scanFiles(
      projectFiles({
        dependencies: { 'small-package': '1.0.0' },
        files: {
          'src/index.ts': "import 'small-package';\nexport const value = 1;\n",
          'node_modules/small-package/package.json': manifest({
            name: 'small-package',
            version: '1.0.0',
          }),
        },
      }),
    );

    expect(issuesOf(result, 'oversized-dependency')).toEqual([]);
  });

  it('does not report tooling packages that ship a binary', async () => {
    const result = await scanFiles(
      projectFiles({
        devDependencies: { 'tool-package': '1.0.0', typescript: '^5.6.0' },
        files: {
          'src/index.ts': "import 'tool-package';\nexport const value = 1;\n",
          'node_modules/tool-package/package.json': manifest({
            name: 'tool-package',
            version: '1.0.0',
            bin: { tool: './cli.js' },
          }),
          'node_modules/tool-package/cli.js': `// ${'x'.repeat(4096)}\n`,
        },
      }),
      { oversizedDependencyBytes: 1024 },
    );

    expect(issuesOf(result, 'oversized-dependency')).toEqual([]);
  });

  it('does not guess sizes when nothing is installed', async () => {
    const result = await scanFiles(
      projectFiles({
        dependencies: { 'unknown-package': '1.0.0' },
        files: { 'src/index.ts': "import 'unknown-package';\n" },
      }),
      { oversizedDependencyBytes: 1 },
    );

    expect(result.project.fileCount).toBeGreaterThan(0);
    expect(issuesOf(result, 'oversized-dependency')).toEqual([]);
  });
});
