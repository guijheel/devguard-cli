import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { DEFAULT_CONFIG_CONTENT } from '../../src/core/config';
import type { ScanResult } from '../../src/core/types';
import { createProject, manifest, projectFiles, type TempProject } from '../helpers/project';

const CLI_PATH = path.resolve(process.cwd(), 'dist', 'cli', 'index.js');
const HAS_BUILD = existsSync(CLI_PATH);

function runCli(args: string[], cwd: string) {
  const result = spawnSync(process.execPath, [CLI_PATH, ...args], {
    cwd,
    encoding: 'utf8',
    env: { ...process.env, NO_COLOR: '1' },
  });

  return {
    status: result.status,
    stdout: result.stdout ?? '',
    stderr: result.stderr ?? '',
  };
}

const projects: TempProject[] = [];

afterEach(async () => {
  await Promise.all(projects.splice(0).map((entry) => entry.cleanup()));
});

async function setup(files: Record<string, string> = {}): Promise<TempProject> {
  // Give every fixture a valid project root; explicit files win over the defaults.
  const project = await createProject({ ...projectFiles(), ...files });
  projects.push(project);
  return project;
}

function unusedDependencyProject(files: Record<string, string> = {}): Record<string, string> {
  return projectFiles({
    dependencies: { lodash: '^4.17.21' },
    files: { 'src/index.ts': 'export const value = 1;\n', ...files },
  });
}

describe.skipIf(!HAS_BUILD)('config CLI', () => {
  it('creates a configuration with devguard config init', async () => {
    const project = await setup();

    const result = runCli(['config', 'init'], project.root);

    expect(result.status).toBe(0);
    expect(result.stdout).toContain('Created devguard.config.json');
    expect(result.stdout).toContain('Available settings');

    const written: unknown = JSON.parse(
      await readFile(path.join(project.root, 'devguard.config.json'), 'utf8'),
    );
    expect(written).toEqual(DEFAULT_CONFIG_CONTENT);
  });

  it('refuses to overwrite without --force when not interactive', async () => {
    const project = await setup({ 'devguard.config.json': '{"severity":"warning"}\n' });

    const refused = runCli(['config', 'init'], project.root);
    expect(refused.status).toBe(2);
    expect(refused.stderr).toContain('already exists');

    const forced = runCli(['config', 'init', '--force'], project.root);
    expect(forced.status).toBe(0);
  });

  it('writes to a custom path with --config', async () => {
    const project = await setup();

    const result = runCli(['config', 'init', '--config', 'config/devguard.json'], project.root);

    expect(result.status).toBe(0);
    expect(existsSync(path.join(project.root, 'config', 'devguard.json'))).toBe(true);
  });

  it('uses the configuration file during a scan', async () => {
    const project = await setup(
      unusedDependencyProject({
        'devguard.config.json': manifest({ ignoreRules: ['unused-dependency'] }),
      }),
    );

    const result = runCli(['scan', '--json'], project.root);
    expect(result.status).toBe(0);

    const payload = JSON.parse(result.stdout) as ScanResult;
    expect(payload.issues).toEqual([]);
    expect(payload.config.file).toBe('devguard.config.json');
    expect(payload.config.ignoredRules).toEqual(['unused-dependency']);
    expect(payload.notes).toEqual([]);
  });

  it('uses an explicit --config path', async () => {
    const project = await setup(
      unusedDependencyProject({
        'config/devguard.json': manifest({ ignoreRules: ['unused-dependency'] }),
      }),
    );

    const result = runCli(['scan', '--json', '--config', 'config/devguard.json'], project.root);
    expect(result.status).toBe(0);

    const payload = JSON.parse(result.stdout) as ScanResult;
    expect(payload.issues).toEqual([]);
    expect(payload.config.file).toBe('config/devguard.json');
  });

  it('excludes paths passed with --ignore', async () => {
    const project = await setup(
      projectFiles({
        files: {
          'src/index.ts': 'export const value = 1;\n',
          'src/legacy/broken.ts': "import './nope';\n",
        },
      }),
    );

    const before = runCli(['scan', '--json'], project.root);
    const beforePayload = JSON.parse(before.stdout) as ScanResult;
    expect(beforePayload.issues.map((issue) => issue.ruleId)).toContain('unresolved-import');

    const after = runCli(['scan', '--json', '--ignore', 'src/legacy/**'], project.root);
    expect(after.status).toBe(0);

    const afterPayload = JSON.parse(after.stdout) as ScanResult;
    expect(afterPayload.issues).toEqual([]);
    expect(afterPayload.config.ignorePatterns).toBe(1);
    expect(afterPayload.project.ignoredSourceCount).toBe(1);
    expect(afterPayload.notes).toHaveLength(1);
  });

  it('supports repeated and comma-separated --ignore-rule values', async () => {
    const project = await setup(unusedDependencyProject());

    const comma = runCli(
      ['scan', '--json', '--ignore-rule', 'unused-dependency,unused-script'],
      project.root,
    );
    expect(comma.status).toBe(0);
    expect((JSON.parse(comma.stdout) as ScanResult).config.ignoredRules).toEqual([
      'unused-dependency',
      'unused-script',
    ]);

    const repeated = runCli(
      ['scan', '--json', '--ignore-rule', 'unused-dependency', '--ignore-rule', 'unused-script'],
      project.root,
    );
    expect(repeated.status).toBe(0);
    expect((JSON.parse(repeated.stdout) as ScanResult).config.ignoredRules).toEqual([
      'unused-dependency',
      'unused-script',
    ]);
  });

  it('rejects unknown rule ids with exit code 2', async () => {
    const project = await setup();

    const result = runCli(['scan', '--ignore-rule', 'unused-scripts'], project.root);

    expect(result.status).toBe(2);
    expect(result.stderr).toContain('unknown rule "unused-scripts"');
  });

  it('rejects absolute ignore patterns with exit code 2', async () => {
    const project = await setup();

    const result = runCli(['scan', '--ignore', '/etc/**'], project.root);

    expect(result.status).toBe(2);
    expect(result.stderr).toContain('relative to the project root');
  });

  it('rejects an invalid configuration file instead of scanning', async () => {
    const project = await setup({
      'src/index.ts': 'export const value = 1;\n',
      'devguard.config.json': '{ "severity": "loud" }',
    });

    const result = runCli(['scan', '--json'], project.root);

    expect(result.status).toBe(2);
    expect(result.stdout).toBe('');
    expect(result.stderr).toContain('Invalid configuration in devguard.config.json');
    expect(result.stderr).toContain('devguard config init');
  });

  it('lets --severity override the configuration file', async () => {
    const project = await setup(
      unusedDependencyProject({ 'devguard.config.json': manifest({ severity: 'error' }) }),
    );

    const hidden = runCli(['scan', '--json'], project.root);
    expect((JSON.parse(hidden.stdout) as ScanResult).issues).toEqual([]);

    const shown = runCli(['scan', '--json', '--severity', 'info'], project.root);
    const payload = JSON.parse(shown.stdout) as ScanResult;
    expect(payload.issues.map((issue) => issue.ruleId)).toContain('unused-dependency');
  });

  it('passes config init flags through the CLI parser', async () => {
    const project = await setup();

    const result = runCli(['config', 'init', '--force', '--no-color'], project.root);

    expect(result.status).toBe(0);
    expect(result.stdout.includes(`${String.fromCharCode(0x1b)}[`)).toBe(false);
  });
});
