import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import {
  detectFrameworks,
  detectPackageManager,
  discoverWorkspaceDirectories,
  findProjectRoot,
  parsePnpmWorkspacePackages,
} from '../../src/core/project-discovery';
import type { PackageManifest } from '../../src/core/types';
import { readManifest } from '../../src/analyzers/dependencies/manifest';
import { createProject, manifest, type TempProject } from '../helpers/project';

let project: TempProject | null = null;

afterEach(async () => {
  await project?.cleanup();
  project = null;
});

describe('findProjectRoot', () => {
  it('walks up to the nearest package.json', async () => {
    project = await createProject({
      'package.json': manifest({ name: 'root-project', version: '1.0.0' }),
      'nested/deep/file.ts': 'export const value = 1;',
    });

    expect(findProjectRoot(path.join(project.root, 'nested', 'deep'))).toBe(
      path.resolve(project.root),
    );
  });
});

describe('detectPackageManager', () => {
  it('uses lockfiles when package.json does not declare a package manager', async () => {
    project = await createProject({
      'package.json': manifest({ name: 'lockfile-project', version: '1.0.0' }),
      'pnpm-lock.yaml': "lockfileVersion: '9.0'\n",
    });
    const root = project.root;
    const rootManifest = await readManifest(path.join(root, 'package.json'));

    expect(detectPackageManager(root, rootManifest)).toEqual({
      manager: 'pnpm',
      lockfile: 'pnpm-lock.yaml',
    });
  });

  it('prefers the packageManager field over lockfiles', async () => {
    project = await createProject({
      'package.json': manifest({
        name: 'field-project',
        version: '1.0.0',
        packageManager: 'yarn@4.1.0',
      }),
      'pnpm-lock.yaml': "lockfileVersion: '9.0'\n",
    });
    const root = project.root;
    const rootManifest = await readManifest(path.join(root, 'package.json'));

    expect(detectPackageManager(root, rootManifest)).toEqual({ manager: 'yarn', lockfile: null });
  });

  it('reports an unknown package manager without lockfiles', async () => {
    project = await createProject({
      'package.json': manifest({ name: 'plain-project', version: '1.0.0' }),
    });
    const root = project.root;
    const rootManifest = await readManifest(path.join(root, 'package.json'));

    expect(detectPackageManager(root, rootManifest)).toEqual({
      manager: 'unknown',
      lockfile: null,
    });
  });
});

describe('detectFrameworks', () => {
  it('detects Next.js and React', () => {
    expect(detectFrameworks([{ dependencies: { next: '^14.0.0' } }])).toEqual(['next', 'react']);
  });

  it('detects Expo', () => {
    expect(detectFrameworks([{ dependencies: { expo: '^51.0.0' } }])).toEqual(['expo', 'react']);
  });

  it('detects React Native as a React project', () => {
    expect(detectFrameworks([{ dependencies: { 'react-native': '^0.74.0' } }])).toEqual(['react']);
  });

  it('considers every workspace manifest', () => {
    const manifests: PackageManifest[] = [
      { name: 'root', dependencies: {} },
      { name: 'web', dependencies: { next: '^14.0.0' } },
    ];
    expect(detectFrameworks(manifests)).toEqual(['next', 'react']);
  });

  it('falls back to Node.js when no UI framework is declared', () => {
    expect(detectFrameworks([{ devDependencies: { typescript: '^5.6.0' } }])).toEqual(['node']);
  });
});

describe('parsePnpmWorkspacePackages', () => {
  it('reads block-style package lists and ignores comments', () => {
    const source = [
      'packages:',
      "  - 'packages/*'",
      '  - "apps/*"',
      '  # - legacy/*',
      "  - '!packages/legacy'",
      'onlyBuiltDependencies:',
      '  - esbuild',
    ].join('\n');

    expect(parsePnpmWorkspacePackages(source)).toEqual([
      'packages/*',
      'apps/*',
      '!packages/legacy',
    ]);
  });

  it('reads flow-style package lists', () => {
    expect(parsePnpmWorkspacePackages("packages: ['packages/*', 'apps/*']")).toEqual([
      'packages/*',
      'apps/*',
    ]);
  });
});

describe('discoverWorkspaceDirectories', () => {
  it('resolves glob patterns to package directories and honours exclusions', async () => {
    project = await createProject({
      'package.json': manifest({ name: 'workspace-root', version: '1.0.0' }),
      'pnpm-workspace.yaml': "packages:\n  - 'packages/*'\n  - '!packages/excluded'\n",
      'packages/app/package.json': manifest({ name: '@fixture/app', version: '1.0.0' }),
      'packages/lib/package.json': manifest({ name: '@fixture/lib', version: '1.0.0' }),
      'packages/excluded/package.json': manifest({ name: '@fixture/excluded', version: '1.0.0' }),
      'packages/not-a-package/readme.md': '# no package.json here',
    });
    const root = project.root;
    const rootManifest = await readManifest(path.join(root, 'package.json'));

    const directories = await discoverWorkspaceDirectories(root, rootManifest);

    expect(
      directories.map((directory) => path.relative(root, directory).split(path.sep).join('/')),
    ).toEqual(['packages/app', 'packages/lib']);
  });

  it('supports npm-style workspaces arrays', async () => {
    project = await createProject({
      'package.json': manifest({
        name: 'workspace-root',
        version: '1.0.0',
        workspaces: ['apps/*'],
      }),
      'apps/web/package.json': manifest({ name: 'web', version: '1.0.0' }),
    });
    const root = project.root;
    const rootManifest = await readManifest(path.join(root, 'package.json'));

    const directories = await discoverWorkspaceDirectories(root, rootManifest);
    expect(directories).toHaveLength(1);
  });
});
