import { readdir } from 'node:fs/promises';
import path from 'node:path';
import type { PathMatcher } from '../../core/config/ignore';
import { toRelative } from '../../utils/paths';

export type FileCategory = 'source' | 'config';

export interface WalkedFile {
  absolutePath: string;
  relativePath: string;
  category: FileCategory;
}

export interface WalkResult {
  files: WalkedFile[];
  truncated: boolean;
  skippedEntries: number;
  /** Ignored source files and source-bearing directories; used to keep unused detection honest. */
  ignoredSourceCount: number;
}

/**
 * Directories that conventionally hold build artifacts. Ignoring one of these cannot hide an
 * import, so excluding it keeps unused-dependency usable for the common `dist/**` pattern.
 */
const BUILD_OUTPUT_DIRECTORIES: ReadonlySet<string> = new Set([
  'dist',
  'build',
  'out',
  'output',
  'coverage',
  'tmp',
  'temp',
  'test-results',
  'htmlcov',
  '.next',
  '.nuxt',
  '.output',
  '.svelte-kit',
  '.vercel',
  '.turbo',
  '.cache',
  '.parcel-cache',
]);

/**
 * Directories that never contain project sources: dependencies, build output and tool caches.
 * Skipping them is both a performance decision and a correctness one — scanning `dist` would
 * produce a flood of duplicate imports.
 */
const IGNORED_DIRECTORIES: ReadonlySet<string> = new Set([
  'node_modules',
  '.git',
  '.hg',
  '.svn',
  'dist',
  'build',
  'out',
  'coverage',
  '.next',
  '.nuxt',
  '.output',
  '.turbo',
  '.cache',
  '.vercel',
  '.expo',
  '.pnpm-store',
  '.yarn',
  '.svelte-kit',
  'storybook-static',
  'bower_components',
  'vendor',
  'target',
  // Test data directories hold intentionally broken projects; scanning them would report
  // issues that belong to the fixtures, not to the project under audit.
  'fixtures',
  '__fixtures__',
  '__snapshots__',
]);

const SOURCE_EXTENSIONS: ReadonlySet<string> = new Set([
  '.ts',
  '.tsx',
  '.mts',
  '.cts',
  '.js',
  '.jsx',
  '.mjs',
  '.cjs',
  '.vue',
  '.svelte',
  '.astro',
  '.mdx',
]);

const CONFIG_BASENAME_PATTERNS: readonly RegExp[] = [
  /^\.(?:eslintrc|prettierrc|babelrc|lintstagedrc|stylelintrc|commitlintrc)(?:\.[^/]*)?$/,
  /^(?:eslint|prettier|babel|postcss|tailwind|next|vite|vitest|jest|playwright|cypress|commitlint|lint-staged|stylelint|tsup|rollup|webpack|turbo|nx|knip|size-limit|semantic-release|nodemon)\.[^/]*\.(?:json|jsonc|js|mjs|cjs|ts|mts|cts|ya?ml|toml)$/,
  /^(?:Dockerfile|Makefile|Procfile)(?:\..+)?$/,
];

const CONFIG_RELATIVE_PATTERNS: readonly RegExp[] = [
  /^\.github\/workflows\/.+\.ya?ml$/,
  /^\.husky\/[^/]+$/,
  /^\.vscode\/[^/]+\.json$/,
];

export function isConfigFile(root: string, absolutePath: string): boolean {
  const relativePath = toRelative(root, absolutePath);
  if (CONFIG_RELATIVE_PATTERNS.some((pattern) => pattern.test(relativePath))) return true;
  const basename = path.basename(absolutePath);
  return CONFIG_BASENAME_PATTERNS.some((pattern) => pattern.test(basename));
}

export function isParseableSource(absolutePath: string): boolean {
  return SOURCE_EXTENSIONS.has(path.extname(absolutePath).toLowerCase());
}

/**
 * Walks the project once and classifies files as source or configuration. File order is sorted so
 * that reports are deterministic across machines.
 */
export async function walkProjectFiles(
  root: string,
  options: { maxFiles: number; ignore?: PathMatcher },
): Promise<WalkResult> {
  const files: WalkedFile[] = [];
  const queue: string[] = [root];
  let truncated = false;
  let skippedEntries = 0;
  let ignoredSourceCount = 0;

  while (queue.length > 0 && !truncated) {
    const directory = queue.shift() as string;

    let entries;
    try {
      entries = await readdir(directory, { withFileTypes: true });
    } catch {
      skippedEntries += 1;
      continue;
    }
    entries.sort((a, b) => a.name.localeCompare(b.name));

    for (const entry of entries) {
      const absolutePath = path.join(directory, entry.name);

      if (entry.isSymbolicLink()) {
        skippedEntries += 1;
        continue;
      }

      if (entry.isDirectory()) {
        if (IGNORED_DIRECTORIES.has(entry.name)) {
          skippedEntries += 1;
          continue;
        }
        // User ignore patterns are applied here, before a directory is descended into, so
        // ignored trees are never listed, read or parsed.
        if (options.ignore?.matches(toRelative(root, absolutePath))) {
          skippedEntries += 1;
          if (!BUILD_OUTPUT_DIRECTORIES.has(entry.name)) ignoredSourceCount += 1;
          continue;
        }
        queue.push(absolutePath);
        continue;
      }

      if (!entry.isFile()) {
        skippedEntries += 1;
        continue;
      }

      if (options.ignore?.matches(toRelative(root, absolutePath))) {
        skippedEntries += 1;
        if (isParseableSource(absolutePath)) ignoredSourceCount += 1;
        continue;
      }

      const config = isConfigFile(root, absolutePath);
      const source = isParseableSource(absolutePath);
      if (!config && !source) continue;

      files.push({
        absolutePath,
        relativePath: toRelative(root, absolutePath),
        category: config ? 'config' : 'source',
      });

      if (files.length >= options.maxFiles) {
        truncated = true;
        break;
      }
    }
  }

  return { files, truncated, skippedEntries, ignoredSourceCount };
}
