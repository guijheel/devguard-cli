import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import type { ParsedImportRecord } from '../../src/analyzers/imports/parse-imports';
import {
  ImportResolver,
  isBuiltinSpecifier,
  matchPathPattern,
  packageNameFromSpecifier,
} from '../../src/analyzers/imports/resolve-imports';
import { loadTsconfig } from '../../src/analyzers/typescript/tsconfig';
import { createProject, type TempProject } from '../helpers/project';

let project: TempProject | null = null;

afterEach(async () => {
  await project?.cleanup();
  project = null;
});

function record(
  specifier: string | null,
  overrides: Partial<ParsedImportRecord> = {},
): ParsedImportRecord {
  return {
    specifier,
    kind: 'import',
    typeOnly: false,
    literal: true,
    line: 1,
    column: 1,
    ...overrides,
  };
}

async function setUp(files: Record<string, string>) {
  project = await createProject({
    'package.json': JSON.stringify({ name: 'resolver-project', version: '1.0.0' }),
    ...files,
  });
  const root = project.root;
  const loaded = loadTsconfig(path.join(root, 'tsconfig.json'), root);
  if (!loaded) throw new Error('tsconfig could not be loaded');

  const resolver = new ImportResolver({
    root,
    workspacePackageNames: new Set(),
    resolverConfigFor: () => loaded.resolver,
  });

  const classify = (specifier: string, containingFile = 'src/index.ts') =>
    resolver.classify(record(specifier), path.join(root, containingFile), root);

  return { root, resolver, classify };
}

const POSIX = (value: string | null | undefined) => (value ?? '').split(path.sep).join('/');

const CONFIG = JSON.stringify({
  compilerOptions: {
    target: 'ES2022',
    module: 'ESNext',
    moduleResolution: 'Bundler',
    strict: true,
    baseUrl: '.',
    paths: { '@/*': ['./src/*'] },
  },
  include: ['src'],
});

describe('ImportResolver', () => {
  it('resolves extensionless relative imports', async () => {
    const { classify } = await setUp({
      'tsconfig.json': CONFIG,
      'src/lib/util.ts': 'export const value = 1;',
    });

    const resolved = classify('./lib/util');
    expect(resolved.target).toBe('relative');
    expect(resolved.resolved).toBe(true);
    expect(POSIX(resolved.resolvedPath)).toMatch(/src\/lib\/util\.ts$/);
  });

  it('maps a .js import to its .ts source', async () => {
    const { classify } = await setUp({
      'tsconfig.json': CONFIG,
      'src/lib/util.ts': 'export const value = 1;',
    });

    const resolved = classify('./lib/util.js');
    expect(resolved.resolved).toBe(true);
    expect(POSIX(resolved.resolvedPath)).toMatch(/src\/lib\/util\.ts$/);
  });

  it('resolves directory imports through index files', async () => {
    const { classify } = await setUp({
      'tsconfig.json': CONFIG,
      'src/components/Button/index.tsx': 'export const Button = () => null;',
    });

    const resolved = classify('./components/Button');
    expect(resolved.resolved).toBe(true);
    expect(POSIX(resolved.resolvedPath)).toMatch(/Button\/index\.tsx$/);
  });

  it('resolves asset imports that bundlers accept', async () => {
    const { classify } = await setUp({
      'tsconfig.json': CONFIG,
      'src/assets/logo.svg': '<svg />',
    });

    const resolved = classify('./assets/logo.svg');
    expect(resolved.resolved).toBe(true);
    expect(POSIX(resolved.resolvedPath)).toMatch(/logo\.svg$/);
  });

  it('resolves tsconfig path aliases', async () => {
    const { classify } = await setUp({
      'tsconfig.json': CONFIG,
      'src/lib/util.ts': 'export const value = 1;',
    });

    const resolved = classify('@/lib/util');
    expect(resolved.target).toBe('alias');
    expect(resolved.resolved).toBe(true);
  });

  it('reports unresolved relative and aliased imports', async () => {
    const { classify } = await setUp({ 'tsconfig.json': CONFIG });

    const relative = classify('./missing');
    expect(relative.target).toBe('relative');
    expect(relative.resolved).toBe(false);

    const alias = classify('@/missing');
    expect(alias.target).toBe('alias');
    expect(alias.resolved).toBe(false);
  });

  it('classifies bare packages, subpaths, builtins and subpath imports', async () => {
    const { classify } = await setUp({ 'tsconfig.json': CONFIG });

    expect(classify('react-dom/client')).toMatchObject({
      target: 'bare',
      packageName: 'react-dom',
    });
    expect(classify('node:fs')).toMatchObject({ target: 'builtin' });
    expect(classify('#internal/config')).toMatchObject({ target: 'subpath-import' });
    expect(classify('virtual:my-plugin')).toMatchObject({ target: 'virtual' });
  });

  it('classifies computed dynamic imports without a specifier', async () => {
    const { root, resolver } = await setUp({ 'tsconfig.json': CONFIG });

    const classified = resolver.classify(
      record(null, { kind: 'dynamic-import', literal: false }),
      path.join(root, 'src/index.ts'),
      root,
    );
    expect(classified.target).toBe('virtual');
    expect(classified.resolved).toBe(true);
  });
});

describe('specifier helpers', () => {
  it('extracts package names from scoped and subpath specifiers', () => {
    expect(packageNameFromSpecifier('lodash/isEqual')).toBe('lodash');
    expect(packageNameFromSpecifier('@scope/pkg/subpath')).toBe('@scope/pkg');
    expect(packageNameFromSpecifier('@scope/pkg')).toBe('@scope/pkg');
  });

  it('identifies Node.js builtins', () => {
    expect(isBuiltinSpecifier('fs')).toBe(true);
    expect(isBuiltinSpecifier('node:fs')).toBe(true);
    expect(isBuiltinSpecifier('fs/promises')).toBe(true);
    expect(isBuiltinSpecifier('react')).toBe(false);
  });

  it('matches tsconfig path patterns', () => {
    expect(matchPathPattern('@/*', '@/lib/util')).toBe('lib/util');
    expect(matchPathPattern('exact', 'exact')).toBe('');
    expect(matchPathPattern('exact', 'exactly')).toBeNull();
    expect(matchPathPattern('@/*', '@/')).toBe('');
    expect(matchPathPattern('@/*', 'other')).toBeNull();
  });
});
