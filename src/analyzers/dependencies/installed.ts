import { existsSync, readFileSync, readdirSync, realpathSync, statSync } from 'node:fs';
import path from 'node:path';
import type { PackageManifest } from '../../core/types';

/**
 * Locates an installed copy of a package, preferring the owning package's `node_modules` and
 * falling back to the hoisted root copy used by npm, yarn and pnpm.
 */
export function findInstalledPackageDirectory(
  root: string,
  packageDirectory: string,
  name: string,
): string | null {
  const candidates = [
    path.join(packageDirectory, 'node_modules', name),
    path.join(root, 'node_modules', name),
  ];

  for (const candidate of candidates) {
    if (!existsSync(candidate)) continue;
    try {
      return realpathSync(candidate);
    } catch {
      return candidate;
    }
  }

  return null;
}

export function readInstalledManifest(directory: string): PackageManifest | null {
  try {
    const parsed: unknown = JSON.parse(readFileSync(path.join(directory, 'package.json'), 'utf8'));
    if (parsed === null || typeof parsed !== 'object' || Array.isArray(parsed)) return null;
    return parsed as PackageManifest;
  } catch {
    return null;
  }
}

/** A package that ships a binary is used as a tool even when it is never imported. */
export function hasInstalledBinary(root: string, packageDirectory: string, name: string): boolean {
  const directory = findInstalledPackageDirectory(root, packageDirectory, name);
  if (!directory) return false;

  const manifest = readInstalledManifest(directory);
  if (!manifest?.bin) return false;
  if (typeof manifest.bin === 'string') return manifest.bin.length > 0;
  return Object.keys(manifest.bin).length > 0;
}

/**
 * Measures the size of an installed package directory.
 *
 * Symlinks inside the package are not followed (pnpm links workspace sources, following them would
 * be incorrect and could loop). The entry limit protects against huge dependency trees.
 */
export function measureDirectorySize(
  directory: string,
  limits: { maxEntries: number } = { maxEntries: 40_000 },
): number | null {
  if (!existsSync(directory)) return null;

  const stack: string[] = [directory];
  let total = 0;
  let entries = 0;

  while (stack.length > 0) {
    const current = stack.pop() as string;

    let dirents;
    try {
      dirents = readdirSync(current, { withFileTypes: true });
    } catch {
      continue;
    }

    for (const dirent of dirents) {
      entries += 1;
      if (entries > limits.maxEntries) return total;

      const absolutePath = path.join(current, dirent.name);
      if (dirent.isSymbolicLink()) continue;
      if (dirent.isDirectory()) {
        stack.push(absolutePath);
        continue;
      }
      if (!dirent.isFile()) continue;

      try {
        total += statSync(absolutePath).size;
      } catch {
        // Unreadable file: ignore it rather than failing the whole measurement.
      }
    }
  }

  return total;
}
