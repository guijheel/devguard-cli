import { writeFile } from 'node:fs/promises';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { scan } from '../../src/index';
import type { ScanResult } from '../../src/core/types';
import {
  createProject,
  manifest,
  projectFiles,
  type ProjectSpec,
  type TempProject,
} from '../helpers/project';

const projects: TempProject[] = [];

afterEach(async () => {
  await Promise.all(projects.splice(0).map((entry) => entry.cleanup()));
});

async function setup(files: Record<string, string>): Promise<TempProject> {
  const project = await createProject(files);
  projects.push(project);
  return project;
}

async function addConfig(root: string, value: Record<string, unknown>): Promise<void> {
  await writeFile(path.join(root, 'devguard.config.json'), manifest(value), 'utf8');
}

function ruleIds(result: ScanResult): string[] {
  return result.issues.map((issue) => issue.ruleId);
}

function spec(files: Record<string, string>, rest: ProjectSpec = {}): Record<string, string> {
  return projectFiles({ ...rest, files: { ...rest.files, ...files } });
}

describe('ignore configuration', () => {
  it('excludes ignored directories before analysis and explains the unused tradeoff', async () => {
    const project = await setup(
      spec(
        {
          'src/index.ts': 'export const value = 1;\n',
          'src/legacy/broken.ts': "import './nope';\nexport const legacy = 1;\n",
          'src/legacy/used.ts': "import { z } from 'zod';\nexport const schema = z.object({});\n",
        },
        { dependencies: { zod: '^3.23.8' } },
      ),
    );

    const before = await scan({ cwd: project.root });
    expect(ruleIds(before)).toContain('unresolved-import');
    expect(before.project.fileCount).toBeGreaterThan(2);

    await addConfig(project.root, { ignore: ['src/legacy/**'] });
    const after = await scan({ cwd: project.root });

    expect(after.issues).toEqual([]);
    expect(after.project.fileCount).toBeLessThan(before.project.fileCount);
    expect(after.project.ignoredSourceCount).toBe(1);
    expect(after.config).toEqual({
      file: 'devguard.config.json',
      ignorePatterns: 1,
      ignoredRules: [],
    });
    expect(after.notes).toHaveLength(1);
    expect(after.notes[0]).toContain('unused-dependency was skipped');
  });

  it('keeps unused-dependency when only build output is ignored', async () => {
    const project = await setup(
      spec(
        {
          'src/index.ts': 'export const value = 1;\n',
          'dist/index.js': 'export const bundled = true;\n',
        },
        { dependencies: { lodash: '^4.17.21' } },
      ),
    );

    await addConfig(project.root, { ignore: ['dist/**'] });
    const result = await scan({ cwd: project.root });

    expect(result.project.ignoredSourceCount).toBe(0);
    expect(result.notes).toEqual([]);
    expect(ruleIds(result)).toContain('unused-dependency');
  });

  it('merges CLI ignore patterns with the configuration file', async () => {
    const project = await setup(
      spec({
        'src/index.ts': 'export const value = 1;\n',
        'src/legacy/broken.ts': "import './nope';\n",
        'src/experimental/broken.ts': "import './missing';\n",
      }),
    );

    await addConfig(project.root, { ignore: ['src/legacy/**'] });

    const configured = await scan({ cwd: project.root });
    expect(configured.issues.map((issue) => issue.file)).toContain('src/experimental/broken.ts');
    expect(configured.issues.map((issue) => issue.file)).not.toContain('src/legacy/broken.ts');

    const withCli = await scan({ cwd: project.root, ignore: ['src/experimental/**'] });
    expect(withCli.issues).toEqual([]);
    expect(withCli.config.ignorePatterns).toBe(2);
  });

  it('does not report unused dependencies when the rule is mentioned in the notes', async () => {
    const project = await setup(
      spec(
        {
          'src/index.ts': 'export const value = 1;\n',
          'src/legacy/used.ts': "import { z } from 'zod';\nexport const schema = z.object({});\n",
        },
        { dependencies: { zod: '^3.23.8', lodash: '^4.17.21' } },
      ),
    );

    await addConfig(project.root, {
      ignore: ['src/legacy/**'],
      ignoreRules: ['unused-dependency'],
    });
    const result = await scan({ cwd: project.root });

    expect(ruleIds(result)).not.toContain('unused-dependency');
    expect(result.notes).toEqual([]);
    expect(result.config.ignoredRules).toEqual(['unused-dependency']);
  });
});

describe('rule configuration', () => {
  const unusedDependencyProject = () =>
    spec({ 'src/index.ts': 'export const value = 1;\n' }, { dependencies: { lodash: '^4.17.21' } });

  it('supports ignoreRules', async () => {
    const project = await setup(unusedDependencyProject());
    await addConfig(project.root, { ignoreRules: ['unused-dependency'] });

    const result = await scan({ cwd: project.root });
    expect(ruleIds(result)).not.toContain('unused-dependency');
  });

  it('supports rules.<id>.enabled = false', async () => {
    const project = await setup(unusedDependencyProject());
    await addConfig(project.root, { rules: { 'unused-dependency': { enabled: false } } });

    const result = await scan({ cwd: project.root });
    expect(ruleIds(result)).not.toContain('unused-dependency');
    expect(result.config.ignoredRules).toEqual([]);
  });

  it('overrides the severity of a rule', async () => {
    const project = await setup(unusedDependencyProject());
    await addConfig(project.root, { rules: { 'unused-dependency': { severity: 'error' } } });

    const result = await scan({ cwd: project.root });
    const issue = result.issues.find((entry) => entry.ruleId === 'unused-dependency');
    expect(issue?.severity).toBe('error');
    expect(result.summary.error).toBe(1);
  });

  it('applies unused-dependency.ignore, including scope wildcards', async () => {
    const project = await setup(
      spec(
        { 'src/index.ts': 'export const value = 1;\n' },
        { dependencies: { 'runtime-loader': '1.0.0', '@runtime/core': '1.0.0' } },
      ),
    );

    const before = await scan({ cwd: project.root });
    expect(ruleIds(before).filter((id) => id === 'unused-dependency')).toHaveLength(2);

    await addConfig(project.root, {
      rules: { 'unused-dependency': { options: { ignore: ['runtime-loader', '@runtime/*'] } } },
    });

    const after = await scan({ cwd: project.root });
    expect(ruleIds(after)).not.toContain('unused-dependency');
  });

  it('applies oversized-dependency.thresholdBytes', async () => {
    const project = await setup(
      spec(
        {
          'src/index.ts': 'export const value = 1;\n',
          'node_modules/big-package/package.json': manifest({
            name: 'big-package',
            version: '1.0.0',
          }),
          'node_modules/big-package/index.js': `export const payload = '${'x'.repeat(4096)}';\n`,
        },
        { dependencies: { 'big-package': '1.0.0' } },
      ),
    );

    const before = await scan({ cwd: project.root });
    expect(ruleIds(before)).not.toContain('oversized-dependency');

    await addConfig(project.root, {
      rules: { 'oversized-dependency': { options: { thresholdBytes: 1024 } } },
    });

    const after = await scan({ cwd: project.root });
    expect(ruleIds(after)).toContain('oversized-dependency');
  });
});

describe('precedence', () => {
  it('lets CLI options override the configuration file', async () => {
    const project = await setup(
      spec(
        { 'src/index.ts': 'export const value = 1;\n' },
        { dependencies: { lodash: '^4.17.21' } },
      ),
    );
    await addConfig(project.root, { severity: 'error' });

    const quiet = await scan({ cwd: project.root });
    expect(quiet.issues).toEqual([]);

    const verbose = await scan({ cwd: project.root, minSeverity: 'info' });
    expect(verbose.issues.map((issue) => issue.ruleId)).toContain('unused-dependency');
  });

  it('lets CLI framework selection override the configuration file', async () => {
    const project = await setup(
      projectFiles({
        packageJson: { dependencies: { next: '14.2.0', react: '18.3.1' } },
        dependencies: { next: '^14.2.0', react: '^18.3.1' },
        files: { 'src/index.ts': 'export const value = 1;\n' },
      }),
    );

    await addConfig(project.root, { framework: 'next' });
    const result = await scan({ cwd: project.root, framework: 'react' });
    expect(result.project.frameworks).toEqual(['react']);
  });
});

describe('invalid configuration', () => {
  it('fails the scan instead of silently ignoring the file', async () => {
    const project = await setup(
      spec({
        'src/index.ts': 'export const value = 1;\n',
        'devguard.config.json': '{ "severity": "loud" }',
      }),
    );

    await expect(scan({ cwd: project.root })).rejects.toMatchObject({ code: 'INVALID_CONFIG' });
  });
});

describe('monorepos', () => {
  it('applies the root configuration to workspace packages', async () => {
    const project = await setup(
      projectFiles({
        name: 'monorepo',
        files: {
          'pnpm-workspace.yaml': "packages:\n  - 'packages/*'\n",
          'pnpm-lock.yaml': '',
          'packages/app/package.json': manifest({
            name: 'app',
            version: '1.0.0',
            private: true,
            dependencies: { lodash: '^4.17.21' },
          }),
          'packages/app/src/index.ts': 'export const value = 1;\n',
        },
      }),
    );

    const before = await scan({ cwd: project.root });
    expect(before.project.isMonorepo).toBe(true);
    expect(ruleIds(before)).toContain('unused-dependency');

    await addConfig(project.root, { ignoreRules: ['unused-dependency'] });
    const after = await scan({ cwd: project.root });
    expect(ruleIds(after)).not.toContain('unused-dependency');
  });
});
