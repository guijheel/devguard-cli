import type { RuleDefinition } from '../core/types';
import { duplicateDependencyRule } from './dependencies/duplicate-dependency';
import { missingDependencyRule } from './dependencies/missing-dependency';
import { oversizedDependencyRule } from './dependencies/oversized-dependency';
import { unusedDependencyRule } from './dependencies/unused-dependency';
import { computedDynamicImportRule } from './imports/computed-dynamic-import';
import { unresolvedImportRule } from './imports/unresolved-import';
import { missingPackageMetadataRule } from './metadata/missing-package-metadata';
import { unusedScriptRule } from './scripts/unused-script';
import { legacyModuleResolutionRule } from './typescript/legacy-module-resolution';
import { missingTsconfigRule } from './typescript/missing-tsconfig';
import { strictDisabledRule } from './typescript/strict-disabled';
import { unresolvedPathsRule } from './typescript/unresolved-paths';

/** Every rule DevGuard ships. Ordering only affects tie-breaking inside a severity bucket. */
export const rules: readonly RuleDefinition[] = [
  missingDependencyRule,
  unresolvedImportRule,
  unusedDependencyRule,
  duplicateDependencyRule,
  oversizedDependencyRule,
  computedDynamicImportRule,
  unusedScriptRule,
  strictDisabledRule,
  missingTsconfigRule,
  unresolvedPathsRule,
  legacyModuleResolutionRule,
  missingPackageMetadataRule,
];

export const ruleIds: readonly string[] = rules.map((rule) => rule.id);
