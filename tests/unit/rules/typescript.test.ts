import { describe, expect, it } from 'vitest';
import { issuesOf, ruleIdsOf, scanFiles } from '../../helpers/scan';
import { projectFiles } from '../../helpers/project';

describe('typescript-strict-disabled', () => {
  it('reports a tsconfig without strict mode', async () => {
    const result = await scanFiles(
      projectFiles({
        tsconfig: { strict: false },
        files: { 'src/index.ts': 'export const value = 1;\n' },
      }),
    );

    const issues = issuesOf(result, 'typescript-strict-disabled');
    expect(issues).toHaveLength(1);
    expect(issues[0]).toMatchObject({ severity: 'warning', file: 'tsconfig.json' });
  });

  it('accepts strict mode enabled directly', async () => {
    const result = await scanFiles(
      projectFiles({ files: { 'src/index.ts': 'export const value = 1;\n' } }),
    );

    expect(issuesOf(result, 'typescript-strict-disabled')).toEqual([]);
  });

  it('resolves strict mode inherited through extends', async () => {
    const result = await scanFiles(
      projectFiles({
        tsconfig: null,
        files: {
          'tsconfig.base.json': JSON.stringify({ compilerOptions: { strict: true } }),
          'tsconfig.json': JSON.stringify({
            extends: './tsconfig.base.json',
            compilerOptions: { module: 'ESNext', moduleResolution: 'Bundler' },
          }),
          'src/index.ts': 'export const value = 1;\n',
        },
      }),
    );

    expect(issuesOf(result, 'typescript-strict-disabled')).toEqual([]);
  });
});

describe('typescript-missing-tsconfig', () => {
  it('reports TypeScript sources without a tsconfig', async () => {
    const result = await scanFiles(
      projectFiles({
        tsconfig: null,
        files: {
          'src/index.ts': 'export const value = 1;\n',
          'src/util.ts': 'export const other = 2;\n',
        },
      }),
    );

    const issues = issuesOf(result, 'typescript-missing-tsconfig');
    expect(issues).toHaveLength(1);
    expect(issues[0]?.severity).toBe('warning');
    expect(issues[0]?.message).toContain('2 files');
  });

  it('does not report a JavaScript-only project without a tsconfig', async () => {
    const result = await scanFiles(
      projectFiles({
        tsconfig: null,
        files: { 'src/index.js': 'export const value = 1;\n' },
      }),
    );

    expect(issuesOf(result, 'typescript-missing-tsconfig')).toEqual([]);
  });
});

describe('typescript-unresolved-paths', () => {
  it('reports an alias whose target does not exist', async () => {
    const result = await scanFiles(
      projectFiles({
        tsconfig: { paths: { '~/*': ['./missing/*'] } },
        files: { 'src/index.ts': 'export const value = 1;\n' },
      }),
    );

    const issues = issuesOf(result, 'typescript-unresolved-paths');
    expect(issues).toHaveLength(1);
    expect(issues[0]?.message).toContain('~/*');
  });

  it('accepts aliases whose target exists', async () => {
    const result = await scanFiles(
      projectFiles({
        tsconfig: { paths: { '@/*': ['./src/*'] } },
        files: {
          'src/index.ts': 'export const value = 1;\n',
          'src/lib/util.ts': 'export const util = 1;\n',
        },
      }),
    );

    expect(issuesOf(result, 'typescript-unresolved-paths')).toEqual([]);
  });

  it('ignores aliases that point at build output', async () => {
    const result = await scanFiles(
      projectFiles({
        tsconfig: { paths: { '@/*': ['./dist/*'] } },
        files: { 'src/index.ts': 'export const value = 1;\n' },
      }),
    );

    expect(issuesOf(result, 'typescript-unresolved-paths')).toEqual([]);
  });
});

describe('typescript-legacy-module-resolution', () => {
  it('reports modern modules with legacy resolution', async () => {
    const result = await scanFiles(
      projectFiles({
        tsconfig: { module: 'ESNext', moduleResolution: 'node' },
        files: { 'src/index.ts': 'export const value = 1;\n' },
      }),
    );

    const issues = issuesOf(result, 'typescript-legacy-module-resolution');
    expect(issues).toHaveLength(1);
    expect(issues[0]?.file).toBe('tsconfig.json');
  });

  it('accepts bundler resolution', async () => {
    const result = await scanFiles(
      projectFiles({ files: { 'src/index.ts': 'export const value = 1;\n' } }),
    );

    expect(issuesOf(result, 'typescript-legacy-module-resolution')).toEqual([]);
  });

  it('does not report CommonJS projects', async () => {
    const result = await scanFiles(
      projectFiles({
        tsconfig: { module: 'CommonJS', moduleResolution: 'node' },
        files: { 'src/index.ts': 'export const value = 1;\n' },
      }),
    );

    expect(ruleIdsOf(result)).not.toContain('typescript-legacy-module-resolution');
  });
});
