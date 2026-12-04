import type { PackageManifest, RuleDefinition } from '../../core/types';
import { ruleDocsUrl } from '../docs';

function isNonEmptyString(value: unknown): boolean {
  return typeof value === 'string' && value.trim() !== '';
}

function hasRepository(repository: PackageManifest['repository']): boolean {
  if (isNonEmptyString(repository)) return true;
  if (repository === null || typeof repository !== 'object') return false;
  return isNonEmptyString(repository.url);
}

export const missingPackageMetadataRule: RuleDefinition = {
  id: 'missing-package-metadata',
  title: 'Incomplete package metadata',
  description:
    'The root package.json is missing fields that npm and GitHub use to describe the project: description, license, repository and keywords.',
  severity: 'info',
  category: 'metadata',
  recommendation:
    'Add the missing fields to package.json; they appear on npm, in GitHub search and in dependency review tools.',
  docs: ruleDocsUrl('missing-package-metadata'),
  run(context) {
    const rootPackage = context.project.packages.find((entry) => entry.isRoot);
    if (!rootPackage) return;

    const manifest = rootPackage.manifest;
    const missing: string[] = [];

    if (!isNonEmptyString(manifest.description)) missing.push('description');
    if (!isNonEmptyString(manifest.license)) missing.push('license');
    if (!hasRepository(manifest.repository)) missing.push('repository');
    if (!Array.isArray(manifest.keywords) || manifest.keywords.length === 0) {
      missing.push('keywords');
    }
    if (manifest.private !== true) {
      if (!isNonEmptyString(manifest.name)) missing.push('name');
      if (!isNonEmptyString(manifest.version)) missing.push('version');
    }

    if (missing.length === 0) return;

    context.report({
      file: 'package.json',
      message: `package.json is missing metadata: ${missing.join(', ')}.`,
    });
  },
};
