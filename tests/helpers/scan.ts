import type { ScanOptions } from '../../src/core/types';
import { scan, type RuleIssue, type ScanResult } from '../../src/index';
import { createProject } from './project';

export async function scanRoot(root: string, options: ScanOptions = {}): Promise<ScanResult> {
  return scan({ cwd: root, ...options });
}

/** Builds a throwaway project, scans it and removes it before returning the result. */
export async function scanFiles(
  files: Record<string, string>,
  options: ScanOptions = {},
): Promise<ScanResult> {
  const project = await createProject(files);
  try {
    return await scanRoot(project.root, options);
  } finally {
    await project.cleanup();
  }
}

export function issuesOf(result: ScanResult, ruleId?: string): RuleIssue[] {
  return ruleId === undefined
    ? [...result.issues]
    : result.issues.filter((issue) => issue.ruleId === ruleId);
}

export function ruleIdsOf(result: ScanResult): string[] {
  return [...new Set(result.issues.map((issue) => issue.ruleId))].sort();
}
