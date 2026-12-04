import { existsSync, statSync } from 'node:fs';
import { readFile, readdir } from 'node:fs/promises';
import path from 'node:path';
import type { Framework, PackageManager, PackageManifest } from '../types';
import { DevGuardError } from '../../utils/errors';

interface LockfileCandidate {
  file: string;
  manager: PackageManager;
}

const LOCKFILES: LockfileCandidate[] = [
  { file: 'pnpm-lock.yaml', manager: 'pnpm' },
  { file: 'bun.lockb', manager: 'bun' },
  { file: 'bun.lock', manager: 'bun' },
  { file: 'yarn.lock', manager: 'yarn' },
  { file: 'package-lock.json', manager: 'npm' },
  { file: 'npm-shrinkwrap.json', manager: 'npm' },
];

const PACKAGE_MANAGERS: ReadonlySet<string> = new Set(['npm', 'pnpm', 'yarn', 'bun']);

/** Walks up from `startDirectory` until a `package.json` is found. */
export function findProjectRoot(startDirectory: string): string {
  let current = path.resolve(startDirectory);

  while (true) {
    if (existsSync(path.join(current, 'package.json'))) return current;

    const parent = path.dirname(current);
    if (parent === current) {
      throw new DevGuardError(
        'NO_PROJECT',
        `No package.json found in ${startDirectory} or any parent directory. DevGuard needs a JavaScript or TypeScript project.`,
      );
    }
    current = parent;
  }
}

export interface PackageManagerDetection {
  manager: PackageManager;
  lockfile: string | null;
}

export function detectPackageManager(
  root: string,
  manifest: PackageManifest,
): PackageManagerDetection {
  const declared = manifest.packageManager?.split('@')[0]?.trim();
  if (declared && PACKAGE_MANAGERS.has(declared)) {
    return { manager: declared as PackageManager, lockfile: null };
  }

  for (const candidate of LOCKFILES) {
    if (existsSync(path.join(root, candidate.file))) {
      return { manager: candidate.manager, lockfile: candidate.file };
    }
  }

  if (existsSync(path.join(root, 'pnpm-workspace.yaml'))) {
    return { manager: 'pnpm', lockfile: null };
  }

  return { manager: 'unknown', lockfile: null };
}

/**
 * Detects the framework a project is built with.
 *
 * Every workspace manifest is inspected: in a monorepo the framework usually lives inside
 * `apps/web`, not at the root. `react` is reported together with `next` and `expo` because both
 * render React, and `node` is only reported when no UI framework was found.
 */
export function detectFrameworks(manifests: readonly PackageManifest[]): Framework[] {
  const declared: Record<string, string> = {};
  for (const manifest of manifests) {
    Object.assign(declared, manifest.dependencies ?? {}, manifest.devDependencies ?? {});
  }

  const frameworks = new Set<Framework>();
  if (declared.next) {
    frameworks.add('next');
    frameworks.add('react');
  }
  if (declared.expo) {
    frameworks.add('expo');
    frameworks.add('react');
  }
  if (declared.react || declared['react-dom'] || declared['react-native']) {
    frameworks.add('react');
  }
  if (frameworks.size === 0) frameworks.add('node');

  const order: Framework[] = ['next', 'expo', 'react', 'node'];
  return order.filter((framework) => frameworks.has(framework));
}

/** Extracts workspace patterns from `pnpm-workspace.yaml` (block and flow style lists). */
export function parsePnpmWorkspacePackages(source: string): string[] {
  const patterns: string[] = [];
  const lines = source.split(/\r?\n/);
  let insidePackages = false;

  for (const rawLine of lines) {
    const withoutComment = rawLine.replace(/(^|\s)#.*$/, '');
    if (withoutComment.trim() === '') continue;

    if (/^packages\s*:/.test(withoutComment)) {
      insidePackages = true;
      const inline = withoutComment.slice(withoutComment.indexOf(':') + 1).trim();
      patterns.push(...extractQuotedValues(inline));
      continue;
    }

    if (!insidePackages) continue;

    const item = /^\s*-\s+(.*)$/.exec(withoutComment);
    if (item?.[1] !== undefined) {
      patterns.push(stripQuotes(item[1].trim()));
      continue;
    }

    // A new top-level key ends the `packages` block.
    if (/^\S/.test(withoutComment)) insidePackages = false;
  }

  return patterns.filter((pattern) => pattern !== '');
}

function extractQuotedValues(source: string): string[] {
  const values: string[] = [];
  const matcher = /(['"])(.*?)\1/g;
  let match: RegExpExecArray | null;
  while ((match = matcher.exec(source)) !== null) {
    values.push(match[2] ?? '');
  }
  return values.filter((value) => value !== '');
}

function stripQuotes(value: string): string {
  return value.replace(/^['"]/, '').replace(/['"]$/, '');
}

/**
 * Resolves the workspace package directories declared by the manifest and by pnpm.
 *
 * Only a small, predictable subset of glob syntax is supported: `*` within a segment and `**` for
 * any depth. That covers the patterns used by npm, yarn and pnpm workspaces in practice.
 */
export async function discoverWorkspaceDirectories(
  root: string,
  manifest: PackageManifest,
): Promise<string[]> {
  const patterns = new Set<string>();

  const pnpmWorkspacePath = path.join(root, 'pnpm-workspace.yaml');
  if (existsSync(pnpmWorkspacePath)) {
    const source = await readFile(pnpmWorkspacePath, 'utf8');
    for (const pattern of parsePnpmWorkspacePackages(source)) patterns.add(pattern);
  }

  const workspaces = manifest.workspaces;
  const declared = Array.isArray(workspaces)
    ? workspaces
    : Array.isArray(workspaces?.packages)
      ? workspaces.packages
      : [];
  for (const pattern of declared) {
    if (typeof pattern === 'string') patterns.add(pattern);
  }

  const include = [...patterns].filter((pattern) => !pattern.startsWith('!'));
  const exclude = [...patterns]
    .filter((pattern) => pattern.startsWith('!'))
    .map((pattern) => pattern.slice(1));

  const directories = new Set<string>();
  for (const pattern of include) {
    for (const directory of await expandWorkspacePattern(root, pattern)) {
      directories.add(directory);
    }
  }
  for (const pattern of exclude) {
    for (const directory of await expandWorkspacePattern(root, pattern)) {
      directories.delete(directory);
    }
  }

  directories.delete(root);
  return [...directories].sort();
}

async function expandWorkspacePattern(root: string, pattern: string): Promise<string[]> {
  const cleaned = pattern.replace(/^\.\//, '').replace(/^\/+/, '').replace(/\/+$/, '');
  if (cleaned === '' || cleaned === '.' || cleaned.includes('..')) return [];

  const segments = cleaned.split('/').filter((segment) => segment !== '');
  const matches = await matchSegments(root, segments, 0);

  return matches.filter((directory) => existsSync(path.join(directory, 'package.json'))).sort();
}

async function matchSegments(
  directory: string,
  segments: readonly string[],
  index: number,
): Promise<string[]> {
  if (index >= segments.length) return [directory];

  const segment = segments[index] as string;

  if (segment === '**') {
    const results = await matchSegments(directory, segments, index + 1);
    for (const child of await listSubdirectories(directory)) {
      results.push(...(await matchSegments(child, segments, index)));
    }
    return results;
  }

  if (segment.includes('*')) {
    const matcher = segmentToRegExp(segment);
    const results: string[] = [];
    for (const child of await listSubdirectories(directory)) {
      if (matcher.test(path.basename(child))) {
        results.push(...(await matchSegments(child, segments, index + 1)));
      }
    }
    return results;
  }

  const next = path.join(directory, segment);
  if (!isDirectory(next)) return [];
  return matchSegments(next, segments, index + 1);
}

function segmentToRegExp(segment: string): RegExp {
  const escaped = segment
    .split('*')
    .map((part) => part.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))
    .join('[^/]*');
  return new RegExp(`^${escaped}$`);
}

async function listSubdirectories(directory: string): Promise<string[]> {
  try {
    const entries = await readdir(directory, { withFileTypes: true });
    return entries
      .filter(
        (entry) =>
          entry.isDirectory() && entry.name !== 'node_modules' && !entry.name.startsWith('.'),
      )
      .map((entry) => path.join(directory, entry.name));
  } catch {
    return [];
  }
}

function isDirectory(candidate: string): boolean {
  try {
    return statSync(candidate).isDirectory();
  } catch {
    return false;
  }
}
