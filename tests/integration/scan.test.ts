import { describe, expect, it } from 'vitest';
import type { ScanResult } from '../../src/core/types';
import { scan } from '../../src/index';
import { renderJsonReport } from '../../src/reporters/json';
import { renderTerminalReport } from '../../src/reporters/terminal';
import { createProject, fixtureProject, projectFiles } from '../helpers/project';
import { issuesOf, ruleIdsOf } from '../helpers/scan';

describe('scan() over fixtures', () => {
  it('reports nothing for the valid Next.js fixture', async () => {
    const result = await scan({ cwd: fixtureProject('valid-next-app') });

    expect(result.issues).toEqual([]);
    expect(result.summary).toEqual({ error: 0, warning: 0, info: 0, total: 0 });
    expect(result.project.packageManager).toBe('pnpm');
    expect(result.project.frameworks).toContain('next');
    expect(result.project.fileCount).toBeGreaterThan(0);
  });

  it('finds the expected problems in the invalid Node.js fixture', async () => {
    const result = await scan({ cwd: fixtureProject('invalid-node-app') });

    expect(ruleIdsOf(result)).toEqual([
      'missing-dependency',
      'missing-package-metadata',
      'typescript-legacy-module-resolution',
      'typescript-strict-disabled',
      'typescript-unresolved-paths',
      'unresolved-import',
      'unused-dependency',
      'unused-script',
    ]);

    const missing = issuesOf(result, 'missing-dependency');
    expect(missing[0]).toMatchObject({ severity: 'error', packageName: 'axios' });

    const unresolved = issuesOf(result, 'unresolved-import');
    expect(unresolved[0]).toMatchObject({ file: 'src/index.ts', line: 4 });

    const unused = issuesOf(result, 'unused-dependency');
    expect(unused.map((issue) => issue.packageName)).toEqual(['left-pad']);

    const scripts = issuesOf(result, 'unused-script');
    expect(scripts.map((issue) => issue.packageName)).toEqual(['deploy:docs']);

    const metadata = issuesOf(result, 'missing-package-metadata');
    expect(metadata[0]?.severity).toBe('info');
    expect(metadata[0]?.message).toContain('description');
  });

  it('handles a pnpm workspace without false positives', async () => {
    const result = await scan({ cwd: fixtureProject('monorepo') });

    expect(result.project.isMonorepo).toBe(true);
    expect(result.project.packageCount).toBe(3);
    expect(result.project.packageManager).toBe('pnpm');
    expect(result.project.frameworks).toEqual(['react']);

    expect(issuesOf(result, 'missing-dependency')).toEqual([]);
    expect(issuesOf(result, 'unresolved-import')).toEqual([]);
    expect(issuesOf(result, 'unused-script')).toEqual([]);

    const unused = issuesOf(result, 'unused-dependency');
    expect(unused).toHaveLength(2);
    expect(unused.every((issue) => issue.packageName === 'lodash')).toBe(true);

    const duplicates = issuesOf(result, 'duplicate-dependency');
    expect(duplicates).toHaveLength(1);
    expect(duplicates[0]?.message).toContain('different version ranges');
  });

  it('reports computed dynamic imports without flagging literal ones', async () => {
    const result = await scan({ cwd: fixtureProject('dynamic-imports') });

    expect(ruleIdsOf(result)).toEqual(['computed-dynamic-import']);
    const computed = issuesOf(result, 'computed-dynamic-import');
    expect(computed[0]).toMatchObject({ severity: 'info', file: 'src/loader.ts' });
  });

  it('ignores generated code', async () => {
    const result = await scan({ cwd: fixtureProject('generated-files') });
    expect(result.issues).toEqual([]);
  });

  it('filters findings by severity', async () => {
    const result = await scan({
      cwd: fixtureProject('invalid-node-app'),
      minSeverity: 'error',
    });

    expect(result.issues.length).toBeGreaterThan(0);
    expect(result.issues.every((issue) => issue.severity === 'error')).toBe(true);
    expect(result.summary.warning).toBe(0);
    expect(result.summary.info).toBe(0);
  });

  it('never includes secrets from env files in the report', async () => {
    const project = await createProject(
      projectFiles({
        files: {
          'src/index.ts': 'export const value = 1;\n',
          '.env': 'SECRET_TOKEN=super-secret-value\n',
          '.env.local': 'OTHER_SECRET=another-secret-value\n',
        },
      }),
    );

    try {
      const result = await scan({ cwd: project.root });
      const json = renderJsonReport(result);
      expect(json).not.toContain('super-secret-value');
      expect(json).not.toContain('another-secret-value');
      expect(json).not.toContain('.env');
    } finally {
      await project.cleanup();
    }
  });

  it('marks truncated scans in the terminal report', async () => {
    const result = await scan({ cwd: fixtureProject('invalid-node-app'), maxFiles: 1 });

    expect(result.project.truncated).toBe(true);
    expect(renderTerminalReport(result, { color: false })).toContain('Scan truncated');
  });

  it('serializes a complete, parseable JSON report', async () => {
    const result = await scan({ cwd: fixtureProject('invalid-node-app') });
    const payload = JSON.parse(renderJsonReport(result)) as ScanResult;

    expect(payload.tool.name).toBe('devguard');
    expect(payload.summary.total).toBe(result.issues.length);
    expect(payload.summary.error).toBeGreaterThan(0);
    expect(payload.issues[0]?.docs).toContain('docs/RULES.md#');
    expect(payload.project.root).toBe(result.project.root);
  });

  it('renders a terminal report with actionable sections', async () => {
    const result = await scan({ cwd: fixtureProject('invalid-node-app') });
    const report = renderTerminalReport(result, { color: false });

    expect(report).toContain('devguard');
    expect(report).toContain('Summary:');
    expect(report).toContain('→');
    expect(report).toContain('docs/RULES.md#');
  });

  it('rejects an unknown framework', async () => {
    await expect(
      scan({ cwd: fixtureProject('valid-next-app'), framework: 'expo' }),
    ).rejects.toThrow(/does not declare it/);
  });

  it('rejects an unknown project directory', async () => {
    const project = await createProject({ 'notes/readme.md': '# no package.json\n' });

    try {
      await expect(scan({ cwd: project.root })).rejects.toThrow(/No package.json found/);
    } finally {
      await project.cleanup();
    }
  });
});
