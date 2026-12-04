import { readFile } from 'node:fs/promises';
import type { DependencyDeclaration, DependencySection, PackageManifest } from '../../core/types';
import { DevGuardError } from '../../utils/errors';

const DEPENDENCY_SECTIONS: DependencySection[] = [
  'dependencies',
  'devDependencies',
  'peerDependencies',
  'optionalDependencies',
];

/** Reads and validates a `package.json`. */
export async function readManifest(manifestPath: string): Promise<PackageManifest> {
  let source: string;
  try {
    source = await readFile(manifestPath, 'utf8');
  } catch (error) {
    throw new DevGuardError('INVALID_MANIFEST', `Unable to read ${manifestPath}.`, {
      cause: error,
    });
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(source);
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error);
    throw new DevGuardError('INVALID_MANIFEST', `Unable to parse ${manifestPath}: ${reason}`, {
      cause: error,
    });
  }

  if (parsed === null || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new DevGuardError('INVALID_MANIFEST', `${manifestPath} is not a JSON object.`);
  }

  return parsed as PackageManifest;
}

export function readStringRecord(value: unknown): Record<string, string> {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) return {};

  const record: Record<string, string> = {};
  for (const [key, entry] of Object.entries(value)) {
    if (typeof entry === 'string') record[key] = entry;
  }
  return record;
}

export function dependenciesOf(manifest: PackageManifest): DependencyDeclaration[] {
  const declarations: DependencyDeclaration[] = [];
  for (const section of DEPENDENCY_SECTIONS) {
    const record = readStringRecord(manifest[section]);
    for (const [name, range] of Object.entries(record)) {
      declarations.push({ name, range, section });
    }
  }
  return declarations;
}

export function scriptsOf(manifest: PackageManifest): Record<string, string> {
  return readStringRecord(manifest.scripts);
}

/** File-system-safe name of a package, used when looking for installed copies. */
export function displayPackageName(packageDirectory: string, manifest: PackageManifest): string {
  if (typeof manifest.name === 'string' && manifest.name !== '') return manifest.name;
  return `(unnamed package in ${packageDirectory})`;
}

export const dependencySectionOrder = DEPENDENCY_SECTIONS;
